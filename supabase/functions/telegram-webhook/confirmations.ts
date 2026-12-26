// Part of the Telegram webhook (index.ts), split out by responsibility in
// the round 2 cleanup (SHR-383). Moved, not changed.
import { AUTOPAY_OTHER_AMOUNT, autopayNotYetMessage, autopayReactionDecision, autopayRecordedLine, autopayWhat } from "../_shared/applib/autopay.js";
import { day } from "../_shared/applib/botFormat.js";
import { householdToday } from "../_shared/applib/day.js";
import { statementLookupFailedMessage, statementReactionDecision } from "../_shared/applib/statementReminder.js";
import { isPrivateChat } from "../_shared/applib/telegramChat.js";
import { lookupUnavailableMessage, PROMPT_FAILED, PROMPT_FOUND, PROMPT_UNADDRESSED, PROMPT_UNKNOWN, resolveConfirmTarget, THUMBS_UP_EMOJIS } from "../_shared/applib/telegramConfirm.js";
import { batchForPrompt, handleListReaction } from "./batchReview.ts";
import { balanceFigure } from "./checks/balanceCheckin.ts";
import { decideDividends, dividendsNotYet, type DividendsPayload, type DividendsResult } from "./checks/dividendReceipts.ts";
import { decideStatement, statementForPrompt } from "./checks/statements.ts";
import { DIVIDENDS_ANSWERED, DIVIDENDS_NOT_YET_REPLY, dividendsDropSummary, dividendsSavedMessage } from "./dividends.ts";
import { supabase } from "./env.ts";
import { edit, inboxKeyboard, ownRecentRecord, RECORD_FAILED, RECORD_UNCHECKED, recordedView, recordEntry, undoKeyboard, viewOf } from "./choices.ts";
import { answeredBelowText, cancelledText, inboxReason, inboxText, recordedText } from "./expenseMessages.ts";
import { appliedLine, BUTTON_KINDS, LAPSED_TOAST, notRecordedLine, proposalKeyboard, proposalLine } from "./proposalWords.ts";
import { proposeTrade } from "./tradeMessages.ts";
import { type TradeDraft, tradeDropSummary, type TradePayload, tradeRefusal, tradeSavedMessage } from "./trades.ts";
import { recordAnswerTarget, recordedAnswerTarget, reply, tgCall } from "./transport.ts";

export const PENDING_WINDOW_MS = 20 * 60 * 1000;


// CONFIRM_REGEX, isReadyForFastConfirm, resolveConfirmTarget and
// ambiguousConfirmMessage all live in _shared/applib/telegramConfirm.js --
// imported where they are used, here and in index.ts. They are pure, and they decide which
// entry a confirmation records, so they are kept where a unit test can reach
// them (QA #2).
export type PendingIntakeRow = {
  id: string;
  status: string;
  raw_text: string | null;
  created_at: string;
  parsed_merchant: string | null;
  parsed_amount: number | string | null;
  parsed_date: string | null;
  parsed_category_id: string | null;
  parsed_account_id: string | null;
  parsed_currency: string | null;
  parsed_kind: string | null;
  confidence: number | string | null;
  // The bot's own fast-confirm prompt for this row, when one was sent. This
  // is what makes a confirmation refer to a specific entry (QA #2).
  confirm_chat_id: number | null;
  confirm_message_id: number | null;
};


export const RECENT_INTAKE_COLUMNS =
  "id, status, raw_text, created_at, parsed_merchant, parsed_amount, parsed_date, parsed_category_id, parsed_account_id, parsed_currency, parsed_kind, confidence, date_guessed, confirm_chat_id, confirm_message_id";


// The intake whose fast-confirm prompt is THIS message, found by the prompt
// itself rather than by searching the recent list.
//
// This is the lookup intake_confirm_prompt_idx was created for, and for a
// while nothing performed it: the binding was resolved in memory over
// a capped, time-windowed recent list rather than by a query -- ten rows, a
// 20-minute window. A prompt outside either bound looked identical to a message
// that was never a prompt, so the handler fell through to the unaddressed rule
// and confirmed a DIFFERENT entry -- QA #2 again, in a narrower form. Reproduced
// by test: reply to a prompt not in the fetched list, and another entry was
// recorded.
//
// No window and no limit here on purpose. A prompt is a prompt however old it
// is, and the pair is unique enough that age adds nothing. Scoped to the
// member so one person's reply can never resolve to another's entry.
export type PromptLookup = { kind: string; row: PendingIntakeRow | null };


export async function intakeForPrompt(
  householdId: string,
  memberId: string,
  chatId: number,
  messageId: number | null
): Promise<PromptLookup> {
  // Nothing was aimed at. This is the ONLY outcome that may fall back to a
  // recent-candidate rule.
  if (messageId == null) return { kind: PROMPT_UNADDRESSED, row: null };

  const { data, error } = await supabase
    .from("intake")
    .select(RECENT_INTAKE_COLUMNS)
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .eq("confirm_chat_id", chatId)
    .eq("confirm_message_id", messageId)
    .maybeSingle();

  // The error used to be discarded, which made a failed query identical to
  // "no such prompt" -- and that fell through to the unaddressed rule and
  // confirmed an entry the member never named. A database error must never
  // be able to decide which expense gets recorded.
  if (error) return { kind: PROMPT_FAILED, row: null };
  if (!data) return { kind: PROMPT_UNKNOWN, row: null };
  return { kind: PROMPT_FOUND, row: data as PendingIntakeRow };
}


// Entries a bare, unaddressed "yes" could plausibly mean. Filtered to pending
// in SQL rather than fetched-then-filtered: the previous query deliberately
// included approved and rejected rows, so nine recent approvals could push a
// second pending entry past its cap of ten and make an ambiguous case look
// like a single obvious one -- a decision taken from an incomplete list, which
// is the shape of QA #2 itself. Asking for one more row than the cap is how
// truncation is detected rather than assumed away.
export const CONFIRM_CANDIDATE_CAP = 25;


export async function confirmCandidates(
  householdId: string,
  memberId: string
): Promise<{ rows: PendingIntakeRow[]; truncated: boolean }> {
  const { data, error } = await supabase
    .from("intake")
    .select(RECENT_INTAKE_COLUMNS)
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .eq("status", "pending")
    // A bank message a phone sent was never said in this chat.
    .neq("source", "sms")
    .gt("created_at", new Date(Date.now() - PENDING_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(CONFIRM_CANDIDATE_CAP + 1);
  // A failed candidate query is reported as truncated, not as "none waiting":
  // an empty list from an error would silently mean "nothing to confirm".
  if (error) return { rows: [], truncated: true };
  const rows = (data ?? []) as PendingIntakeRow[];
  return { rows: rows.slice(0, CONFIRM_CANDIDATE_CAP), truncated: rows.length > CONFIRM_CANDIDATE_CAP };
}


// A typed "yes", or a 👍/✅ reaction on the entry's message (see
// handleReaction below), records an entry through recordEntry (choices.ts),
// the one place the bot records an expense, as a tap on Record does.
//
// A 👍 is on the entry's message, so that message turns into the tick line
// with Undo. A typed "yes" gets the tick line with Undo as a new message, tied
// to the entry so its Undo works, and the message it answered loses its
// buttons: an answer further up the chat is not left out of sight.
export async function confirmPendingIntake(chatId: number, member: { id: string; household_id: string }, row: PendingIntakeRow, via: "text" | "reaction" = "text"): Promise<void> {
  const householdId = member.household_id;
  const promptId = Number(row.confirm_chat_id) === chatId && row.confirm_message_id != null ? Number(row.confirm_message_id) : null;
  const outcome = await recordEntry(householdId, member.id, row);
  if (outcome.kind === "failed" || outcome.kind === "unchecked") {
    await reply(chatId, outcome.kind === "failed" ? RECORD_FAILED : RECORD_UNCHECKED);
    return;
  }
  const view = await viewOf(row);
  if (outcome.kind === "duplicate") {
    // Never recorded twice: it waits in the Inbox, and its message no
    // longer offers Record.
    const text = inboxText(view, inboxReason(row, outcome.duplicate));
    if (promptId) {
      await supabase.from("intake").update({ confirm_chat_id: null, confirm_message_id: null }).eq("id", row.id).eq("confirm_message_id", promptId);
      await edit(chatId, promptId, text, inboxKeyboard());
    }
    if (via === "text" || !promptId) await reply(chatId, text, inboxKeyboard());
    return;
  }
  // Recorded by someone else a moment earlier: shown as its record has it,
  // with no Undo, since the bot did not record it.
  if (outcome.kind === "already") {
    const { data } = await supabase.from("intake").select("transaction_id").eq("id", row.id).maybeSingle();
    const line = recordedText(await recordedView({ ...row, transaction_id: (data as { transaction_id?: string | null } | null)?.transaction_id ?? null }));
    if (promptId) await edit(chatId, promptId, line);
    if (via === "text" || !promptId) await reply(chatId, line);
    return;
  }
  const line = recordedText(view);
  const undo = undoKeyboard(row.id, outcome.transactionId);
  if (via === "reaction" && promptId) {
    await edit(chatId, promptId, line, undo);
    return;
  }
  const sent = await reply(chatId, line, undo);
  if (sent != null) {
    await supabase.from("intake").update({ confirm_chat_id: chatId, confirm_message_id: sent }).eq("id", row.id).eq("status", "approved");
    // The question points to the answer below rather than repeating it, so
    // an Undo there leaves nothing above still saying recorded.
    if (promptId) await edit(chatId, promptId, answeredBelowText(view));
  } else if (promptId) {
    // The answer did not send: the question, still tied to the entry,
    // shows it recorded with its Undo instead.
    await edit(chatId, promptId, line, undo);
  }
}

// A "yes" Telegram delivered again after the first delivery recorded the
// entry and then died (its tick line failed to send, say). When the record
// is the bot's own from the last ten minutes, the tick line with Undo is
// sent now and the entry tied to it, so the member is not left with a
// recorded expense and no way to take it back (the review of the bot).
// Recorded by anyone else, it is only said to be recorded.
export async function answerRecordedAgain(chatId: number, member: { id: string; household_id: string }, row: PendingIntakeRow & { transaction_id?: string | null }): Promise<void> {
  const own = await ownRecentRecord(member.household_id, row.id, row.transaction_id);
  if (!own) {
    await reply(chatId, "That one is already recorded. Anything else waiting needs its own yes.");
    return;
  }
  const view = await recordedView(row);
  const earlier = Number(row.confirm_chat_id) === chatId && row.confirm_message_id != null ? Number(row.confirm_message_id) : null;
  const sent = await reply(chatId, recordedText(view), undoKeyboard(row.id, own));
  if (sent == null) return;
  await supabase.from("intake").update({ confirm_chat_id: chatId, confirm_message_id: sent }).eq("id", row.id).eq("status", "approved");
  // Whatever the entry was tied to before (its question, or a tick line the
  // first delivery did send) now points here, so only one Undo stands.
  if (earlier != null && earlier !== sent) await edit(chatId, earlier, answeredBelowText(view));
}


// A "no" sets an entry aside, as Discard does: as a reply to its message, or
// bare while it is the one entry waiting for an answer.
export async function discardPendingIntake(chatId: number, memberId: string, row: PendingIntakeRow): Promise<void> {
  const { data, error } = await supabase.from("intake").update({ status: "rejected" }).eq("id", row.id).eq("member_id", memberId).eq("status", "pending").select("id");
  if (error) {
    await reply(chatId, "Couldn't cancel that. Nothing changed — try again in a minute.");
    return;
  }
  if (!data?.length) {
    await reply(chatId, "That one was settled in the app, so nothing was cancelled.");
    return;
  }
  const line = cancelledText(await viewOf(row));
  if (Number(row.confirm_chat_id) === chatId && row.confirm_message_id != null) await edit(chatId, Number(row.confirm_message_id), line);
  await reply(chatId, line);
}


// A 👍/✅ reaction (long-press a message in Telegram, no typing needed) on one
// of the bot's own fast-confirm prompts. The reaction event carries the
// message_id it was placed on, which is exactly the id recorded on the intake
// when that prompt was sent -- so this route resolves to one specific entry
// rather than to whichever is newest. Requires the bot's webhook to be
// registered for "message_reaction" updates (see the ?setup=1 handler).
export async function handleReaction(reaction: Record<string, unknown>, updateId: unknown = null): Promise<Response> {
  const chat = reaction.chat as Record<string, unknown> | undefined;
  const user = reaction.user as Record<string, unknown> | undefined;
  const chatId = chat?.id as number | undefined;
  const fromId = user?.id as number | undefined;
  const messageId = reaction.message_id as number | undefined;
  const newReaction = reaction.new_reaction as Array<{ type?: string; emoji?: string }> | undefined;
  if (!chatId || !fromId) return new Response("ok");
  // Same boundary as a typed message: a 👍 in a group must not record an
  // expense or draw a reply carrying an amount. Silently, since a reaction is
  // not addressed to anyone.
  if (!isPrivateChat(chat)) return new Response("ok");
  const emojis = (newReaction ?? []).filter((r) => r.type === "emoji").map((r) => r.emoji ?? "");
  const thumbsUp = emojis.some((e) => THUMBS_UP_EMOJIS.has(e));
  // An autopay question also takes 👌, and 👎 for "not yet".
  const autopayDecision = emojis.map(autopayReactionDecision).find((d) => d != null) ?? null;
  if (!thumbsUp && !autopayDecision) return new Response("ok");

  const { data: member, error: memberError } = await supabase
    .from("household_members")
    .select("id, household_id")
    .eq("telegram_user_id", fromId)
    .maybeSingle();
  // A failed lookup goes back for a retry rather than dropping the reaction
  // as a stranger's (SHR-436).
  if (memberError) throw new Error("member lookup failed");
  if (!member) return new Response("ok");

  // A reaction on a statement question, in the chat it was asked in, answers it.
  const statement = await statementForPrompt(member.household_id, chatId, messageId ?? null);
  if (statement.kind === "failed") {
    await reply(chatId, statementLookupFailedMessage());
    return new Response("ok");
  }
  if (statement.kind === "found") {
    const decision = emojis.map(statementReactionDecision).find((d) => d != null) ?? null;
    if (decision && statement.row.status === "waiting") await decideStatement(chatId, member.id, statement.row, decision, { via: "reaction" });
    return new Response("ok");
  }

  // A 👍 on the bot's message proposing a balance or a goal contribution
  // applies it. One on a proposal already decided says nothing: a reaction is
  // not a question.
  const proposal = await proposalForPrompt(member.household_id, member.id, chatId, messageId ?? null);
  if (proposal.kind === PROMPT_FAILED) {
    await reply(chatId, lookupUnavailableMessage());
    return new Response("ok");
  }
  if (proposal.kind === PROMPT_FOUND && proposal.row) {
    // A 👍 on the month-end check-in is "seen", not "all unchanged".
    if (isCheckinProposal(proposal.row)) return new Response("ok");
    if (proposal.row.kind === "autopay_payment") {
      if (proposal.row.status === "proposed" && autopayDecision) await decideAutopay(chatId, member.id, proposal.row, autopayDecision, null, { via: "reaction", messageId: messageId ?? undefined });
      return new Response("ok");
    }
    if (proposal.row.kind === "dividends_received" && !thumbsUp && autopayDecision === "not_yet") {
      if (proposal.row.status === "proposed") await dividendsNotYet(chatId, member.id, proposal.row, { via: "reaction", messageId: messageId ?? undefined });
      return new Response("ok");
    }
    if (proposal.row.status === "proposed" && thumbsUp) {
      await decideProposal(chatId, member.id, proposal.row, "apply", { householdId: member.household_id, updateId }, { via: "reaction", messageId: messageId ?? undefined });
    }
    return new Response("ok");
  }
  if (!thumbsUp) return new Response("ok");

  // Unlike a typed "yes", a reaction always names the message it is on, so
  // this route can always be exact. A 👍 on a message that isn't one of our
  // fast-confirm prompts confirms nothing at all now -- it used to approve
  // whatever was newest (QA #2).
  // A reaction always names the message it is on, so this route is ALWAYS
  // addressed -- there is no such thing as an unaddressed 👍. No candidate
  // list is fetched or passed: a reaction on something that is not one of our
  // prompts must confirm nothing, and the surest way to guarantee that is to
  // give the resolver nothing to fall back to. The previous code did pass a
  // recent list, and a 👍 on an unrelated message approved the sole pending
  // entry while a comment claimed it confirmed nothing.
  // A 👍 on a numbered list says how to answer it: a reaction carries neither
  // the day an entry may need nor the list's text to check against.
  const batch = await batchForPrompt(member.household_id, member.id, chatId, messageId ?? null);
  if (batch === "failed") {
    await reply(chatId, lookupUnavailableMessage());
    return new Response("ok");
  }
  if (batch.length >= 2) {
    await handleListReaction(chatId, batch);
    return new Response("ok");
  }
  const look = await intakeForPrompt(member.household_id, member.id, chatId, messageId ?? null);
  const target = resolveConfirmTarget({ lookup: look.kind, row: look.row });
  if (target.kind === "one") await confirmPendingIntake(chatId, member, target.row, "reaction");
  else if (target.kind === "unavailable") await reply(chatId, lookupUnavailableMessage());
  // 'unknown' and 'none' stay silent here: a reaction on an ordinary message
  // is not a question, and answering every stray 👍 would be noise.
  return new Response("ok");
}


// ---------------------------------------------------------------------------
// Proposals: balances and goal contributions wait for a "yes"
// ---------------------------------------------------------------------------
//
// A balance or a goal contribution read from a message used to be written the
// moment the model read it, so one misread figure changed net worth, and the
// figure it replaced survived only in the chat. Now the bot saves what it
// read as a proposal (bot_proposals), shows the change, and writes nothing
// until the sender answers that message: "yes" or 👍 applies it through
// apply_bot_proposal(), "no" drops it. Expenses are unchanged; they already
// wait in the Inbox or for a "yes".

export type ProposalRow = {
  id: string;
  kind: string;
  status: string;
  payload: Record<string, unknown>;
  prompt_message_id: number | null;
  created_at: string;
  expires_at: string;
  result: Record<string, unknown> | null;
};


export const PROPOSAL_COLUMNS = "id, kind, status, payload, prompt_message_id, created_at, expires_at, result";


// The proposal whose message this replies to or reacts to, found by that
// message rather than by recency, for the same reasons as intakeForPrompt.
// Scoped to the member: only the sender can answer their own proposal.
export async function proposalForPrompt(
  householdId: string,
  memberId: string,
  chatId: number,
  messageId: number | null,
): Promise<{ kind: string; row: ProposalRow | null }> {
  if (messageId == null) return { kind: PROMPT_UNADDRESSED, row: null };
  const { data, error } = await supabase
    .from("bot_proposals")
    .select(PROPOSAL_COLUMNS)
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .eq("chat_id", chatId)
    .eq("prompt_message_id", messageId)
    // A trade still being asked about has a question, not a confirmation:
    // its answers are read by answerTradeQuestion, and no "yes" applies it.
    .neq("status", "asking")
    .maybeSingle();
  if (error) return { kind: PROMPT_FAILED, row: null };
  if (data) return { kind: PROMPT_FOUND, row: data as ProposalRow };
  // An autopay question is asked again each morning until it is answered,
  // and an answer to any of those messages counts. The latest is
  // prompt_message_id; the earlier ones are kept in the payload.
  const { data: earlier, error: earlierError } = await supabase
    .from("bot_proposals")
    .select(PROPOSAL_COLUMNS)
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .eq("chat_id", chatId)
    .eq("kind", "autopay_payment")
    .contains("payload", { asked_message_ids: [messageId] })
    .limit(1);
  if (earlierError) return { kind: PROMPT_FAILED, row: null };
  if (earlier?.length) return { kind: PROMPT_FOUND, row: earlier[0] as ProposalRow };
  return { kind: PROMPT_UNKNOWN, row: null };
}


// The member's proposals still waiting from the last few minutes, asked
// about: what a bare "yes" or "no" could be about. Older ones stay
// answerable by replying to them, until they lapse.
export async function openProposals(householdId: string, memberId: string): Promise<{ rows: ProposalRow[]; failed: boolean }> {
  const now = Date.now();
  const { data, error } = await supabase
    .from("bot_proposals")
    .select(PROPOSAL_COLUMNS)
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .eq("status", "proposed")
    // Only proposals whose question is recorded as sent. One without could be
    // a change the member never saw: left behind by a run that died between
    // saving and asking, when the redelivery then read the message as
    // something else and never came back to it.
    .not("prompt_message_id", "is", null)
    // An autopay or dividend question waits all day for an answer, often
    // hours after it was asked, so a bare "paid" or "yes" counts for it
    // whenever it comes. Everything else counts only for a few minutes.
    .or(`created_at.gt.${new Date(now - PENDING_WINDOW_MS).toISOString()},kind.eq.autopay_payment,kind.eq.dividends_received`)
    .gt("expires_at", new Date(now).toISOString())
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) return { rows: [], failed: true };
  // Except a dividend question about a confirmed balance: its "no" records
  // and moves the fund, so a bare one counts only for a few minutes, as for
  // anything else. And never a month-end check-in: "what did each close
  // at?" is answered with the balances, or by a reply or All unchanged, not
  // by a bare "yes" meant for something else.
  const rows = ((data ?? []) as ProposalRow[]).filter((r) =>
    !(r.kind === "dividends_received" && (r.payload as { ask?: unknown } | null)?.ask != null &&
      Date.parse(String(r.created_at)) <= now - PENDING_WINDOW_MS) &&
    !(r.payload as { checkin?: unknown } | null)?.checkin
  );
  return { rows, failed: false };
}


// The member's proposal decided in the last few minutes, if any: what a
// second bare "yes", or Telegram redelivering the first, is about once
// nothing is waiting. Answering it with what was saved beats letting the
// "yes" fall through to capture, where it would land in the Inbox as an
// expense called "yes" and the member would never hear that the change was
// saved. Kept short, so a later "yes" meant for something else is not taken
// for it.
export const RECENT_DECISION_MS = 5 * 60 * 1000;


export async function recentlyDecidedProposal(householdId: string, memberId: string): Promise<{ row: ProposalRow | null; failed: boolean }> {
  const { data, error } = await supabase
    .from("bot_proposals")
    .select(PROPOSAL_COLUMNS)
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .in("status", ["applied", "cancelled"])
    .gt("decided_at", new Date(Date.now() - RECENT_DECISION_MS).toISOString())
    .order("decided_at", { ascending: false })
    .limit(1);
  if (error) return { row: null, failed: true };
  return { row: ((data ?? [])[0] as ProposalRow | undefined) ?? null, failed: false };
}


// Saves a proposal and sends the message that asks about it. Keyed by the
// Telegram update, so a redelivered message never makes a second one.
//
// What is saved must always be what the question shows, because a "yes" to
// the question applies the saved row. So a proposal whose question did not
// reach the member is deleted and the update thrown back for Telegram to
// retry; the retry proposes whatever it reads then (the model may read the
// message differently the second time). For the same reason, a redelivery
// that finds a proposal already asked about leaves it alone, and one that
// finds a proposal never asked about (a crash between saving and asking)
// rewrites it to this reading before asking.
export async function sendProposal(
  chatId: number,
  householdId: string,
  memberId: string,
  kind: "account_balances" | "goal_contribution" | "transfer" | "trade" | "trade_undo",
  payload: Record<string, unknown>,
  prompt: string,
  updateId: unknown,
): Promise<void> {
  // The update a proposal answers, so a redelivery finds it rather than
  // asking twice. One message that makes several proposals (a broker
  // statement) passes a key of its own for each, as a string.
  const sourceRef = typeof updateId === "number" ? String(updateId) : typeof updateId === "string" && updateId ? updateId : null;
  const inserted = await supabase
    .from("bot_proposals")
    .insert({ household_id: householdId, member_id: memberId, kind, payload, chat_id: chatId, source_ref: sourceRef })
    .select("id, status, prompt_message_id")
    .single();
  let row = inserted.data as { id: string; status: string; prompt_message_id: number | null } | null;
  if (inserted.error) {
    // Anything but a redelivery is a failure to save: thrown, so the update
    // is released and Telegram retries it, rather than asking about a change
    // that does not exist.
    if (inserted.error.code !== "23505" || !sourceRef) throw new Error(`bot_proposals insert failed (${inserted.error.code ?? "no code"})`);
    const existing = await supabase
      .from("bot_proposals")
      .select("id, status, prompt_message_id")
      .eq("household_id", householdId)
      .eq("source_ref", sourceRef)
      .single();
    if (existing.error || !existing.data) throw new Error("bot_proposals lookup after a redelivery failed");
    row = existing.data as { id: string; status: string; prompt_message_id: number | null };
    // Answered already, or its question already reached the member.
    if (row.status !== "proposed" || row.prompt_message_id != null) return;
    const rewritten = await supabase
      .from("bot_proposals")
      .update({ kind, payload })
      .eq("id", row.id)
      .eq("status", "proposed")
      .is("prompt_message_id", null)
      .select("id");
    if (rewritten.error) throw new Error(`bot_proposals rewrite after a redelivery failed (${rewritten.error.code ?? "no code"})`);
    if (!rewritten.data?.length) return;
  }
  if (!row) throw new Error("bot_proposals insert returned no row");

  let messageId: number | null;
  try {
    messageId = await reply(chatId, prompt, proposalKeyboard(kind, row.id));
  } catch (err) {
    await discardUnaskedProposal(row.id);
    throw err;
  }
  if (messageId == null) {
    await discardUnaskedProposal(row.id);
    throw new Error("the proposal's question was not delivered");
  }
  // Without the question's id the proposal cannot be answered at all (a bare
  // answer counts only asked-about proposals), so one retry, and then the
  // question is withdrawn and the update thrown back: the redelivery finds
  // the proposal unasked, rewrites it to what it reads then and asks again.
  // Withdrawing matters because that reading may differ, and an answer the
  // member typed against the first question would otherwise save the second.
  let recorded = await supabase.from("bot_proposals").update({ prompt_message_id: messageId }).eq("id", row.id);
  if (recorded.error) recorded = await supabase.from("bot_proposals").update({ prompt_message_id: messageId }).eq("id", row.id);
  if (recorded.error) {
    await tgCall("deleteMessage", { chat_id: chatId, message_id: messageId }).catch(() => {});
    throw new Error(`recording the proposal's question failed (${recorded.error.code ?? "no code"})`);
  }
}


// Removes a proposal whose question never reached the member, so no "yes"
// can apply a change they were not shown. Only while nobody has answered it
// and no question is recorded against it.
export async function discardUnaskedProposal(id: string): Promise<void> {
  await supabase.from("bot_proposals").delete().eq("id", id).eq("status", "proposed").is("prompt_message_id", null);
}



export type ProposalItem = { account_id?: string; name?: string; type?: string; currency?: string | null; old_balance?: number | string | null; new_balance?: number | string | null; balance?: number | string | null; reason?: string; amount?: number | string; occurred_at?: string; already_recorded?: boolean };

export type ProposalResult = { kind?: string; applied?: ProposalItem[]; skipped?: ProposalItem[] };


export function itemFigure(item: ProposalItem, balance: number | string | null | undefined): string {
  return balanceFigure({ id: "", name: item.name ?? "", type: item.type ?? "", currency: item.currency ?? "AED", balance: balance == null ? null : Number(balance), balance_as_of: null, owner_member_id: null, is_shared: true });
}


// What applying a proposal did, in exact figures. Not phrased by the model:
// this is the record of a write. labels name a month-end check-in's accounts
// as the check-in did (balancesOutcome).
export function proposalOutcomeMessage(data: Record<string, unknown>, labels: Map<string, string> | null = null): string {
  const outcome = String(data.outcome ?? "");
  if (outcome === "cancelled") return "You dropped that one, so nothing was changed.";
  if (outcome === "expired") return "That was more than a day ago, so I've let it lapse and changed nothing. Send it again if it still holds.";
  // An autopay bill no longer on autopay, or stopped: nothing recorded, and
  // the question closed, since the morning check will not ask about it again.
  if (outcome === "not_autopay") {
    const bill = ((data.skipped as Array<{ name?: string }> | undefined) ?? [])[0];
    return `${bill?.name ?? "That bill"} is off autopay: nothing recorded. Use Mark paid in Recurring if you paid it.`;
  }
  // An autopay bill moved account or category since it was asked: nothing
  // recorded, and the question left open to be asked again about the bill as
  // it is now.
  if (outcome === "changed") {
    const bill = ((data.skipped as Array<{ name?: string }> | undefined) ?? [])[0];
    return `${bill?.name ?? "That bill"} changed in Rokda since I asked: nothing recorded. I'll ask again tomorrow.`;
  }
  if (outcome !== "applied") return "I can't find that change any more, so nothing was changed. Send it again if it still holds.";

  // A second "yes" gets the first answer again, marked as such.
  const repeat = data.result != null;
  const result = (repeat ? data.result : data) as ProposalResult;
  const applied = result.applied ?? [];
  const skipped = result.skipped ?? [];
  const parts: string[] = [];

  // An autopay bill (the revamp, phase 8c): its tick line, or "Already
  // recorded" when it was in Rokda before or this repeats an answer.
  if (result.kind === "autopay_payment") {
    const b = applied[0] as (ProposalItem & { next_due?: string | null }) | undefined;
    if (!b) return AUTOPAY_GONE;
    return repeat || b.already_recorded ? `Already recorded · ${autopayWhat(b)}` : autopayRecordedLine(b);
  }

  // A transfer or goal contribution: its tick line, or "Already recorded"
  // when this answer repeats one given before (proposalWords.ts).
  if (result.kind === "transfer" || result.kind === "goal_contribution") {
    const done = appliedLine(result as { kind: string; applied: Array<Record<string, unknown>> });
    if (!done) return notRecordedLine(result.kind);
    return repeat || done.already ? `Already recorded · ${done.what}` : done.line;
  }

  // Balances (the revamp, phase 8c): a tick line each, confirmed today, or
  // "Already recorded" for an answer repeated after it was saved, then what
  // was not saved and why.
  const lead = repeat ? "Already recorded · " : "✓ ";
  const named = (a: ProposalItem) => labels?.get(String(a.account_id)) ?? a.name;
  for (const a of applied) {
    parts.push(Number(a.old_balance) === Number(a.new_balance)
      ? `${lead}${named(a)} · ${itemFigure(a, a.new_balance)} · unchanged`
      : `${lead}${named(a)} · ${itemFigure(a, a.old_balance)} → ${itemFigure(a, a.new_balance)}`);
  }
  for (const item of skipped) {
    if (item.reason === "changed" && labels) {
      // All unchanged sent nothing to save: the balance moved in the app
      // after the check-in showed it, so that one is not confirmed.
      parts.push(`Not confirmed · ${named(item)} changed in the app since: ${itemFigure(item, item.balance)}.`);
    } else if (item.reason === "changed") {
      parts.push(`Not saved · ${item.name} reads ${itemFigure(item, item.balance)} in the app now. Send it again if yours is right.`);
    } else {
      parts.push(`Not saved · ${item.name ?? "an account"} is closed in the app.`);
    }
  }
  return parts.join("\n") || "Nothing to change.";
}


// What a proposal would change, in a few words, for the reply that drops it:
// a bare "no" must say what it dropped.
export function proposalSummary(row: { kind: string; payload: Record<string, unknown> }): string {
  const payload = row.payload ?? {};
  if (row.kind === "trade" || row.kind === "trade_undo") return tradeDropSummary(payload as TradePayload, row.kind);
  if (row.kind === "dividends_received") return dividendsDropSummary(payload as DividendsPayload);
  if (row.kind === "autopay_payment") {
    return `${String(payload.name ?? "the bill")} (AED ${Number(payload.amount ?? 0).toFixed(2)})`;
  }
  if (row.kind === "goal_contribution" || row.kind === "transfer") return proposalLine(row.kind, payload);
  const names = ((payload.items as Array<{ name?: unknown }>) ?? []).map((i) => String(i.name ?? "an account"));
  if (!names.length) return "balance change";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.length === 1 ? "balance" : "balances"} for ${list}`;
}


// For an answer to a proposal already decided: what happened to it, with the
// saved figures again when it was applied.
export function decidedProposalMessage(row: ProposalRow): string {
  if (row.kind === "autopay_payment") return settledOutcome(row).said;
  if (row.kind === "dividends_received") {
    const payload = row.payload as DividendsPayload;
    if (row.status === "applied") return dividendsSavedMessage(payload.fund_name, payload.currency, row.result as DividendsResult, true);
    const result = (row.result ?? {}) as { error?: string; not_yet?: boolean };
    if (row.status === "cancelled" && result.not_yet) return DIVIDENDS_NOT_YET_REPLY;
    if (row.status === "cancelled") return `Left for the app · ${dividendsDropSummary(payload)}`;
    if (result.error === "answered") return DIVIDENDS_ANSWERED;
    return "That lapsed or changed: nothing recorded. Record them on the holding in the app.";
  }
  if (BUTTON_KINDS.has(row.kind)) return settledOutcome(row).said;
  if (row.status === "applied") return row.result ? proposalOutcomeMessage({ outcome: "applied", result: row.result }) : "That one is already saved.";
  if (row.status === "cancelled") return `You dropped ${proposalSummary(row)}, so nothing was changed.`;
  return "That one has lapsed, so nothing was changed. Send it again if it still holds.";
}


// How an answer to a proposal reached the bot: typed (a "yes" or "no"), a
// 👍 on its question, or a tap on one of its buttons, which is answered with
// a toast.
export type Answering = { via: "text" } | { via: "reaction"; messageId?: number } | { via: "tap"; toast: (text?: string, alert?: boolean) => Promise<unknown>; messageId: number };
export const TYPED: Answering = { via: "text" };

// What became of a proposal with buttons (proposalWords.ts): what its
// question now shows, what a typed answer is told (the same, unless it
// repeats an answer given before), and the toast for a tap.
export type Settled = { said: string; shown?: string; toast: string };

// Tells the member what became of a proposal with buttons. A 👍 or a tap
// turns the question itself into the outcome. A typed answer gets the outcome
// as a new message, and the question loses its buttons too: the answer may
// be far down the chat from it, and its buttons must not offer what is done.
export async function settleQuestion(chatId: number, proposal: ProposalRow, answering: Answering, outcome: Settled): Promise<void> {
  const shown = outcome.shown ?? outcome.said;
  // A tap or a 👍 turns the message it was on: an autopay bill asked on
  // several mornings can be answered on any of them.
  const prompt = answering.via !== "text" && answering.messageId != null ? answering.messageId : proposal.prompt_message_id;
  if (answering.via === "tap") await answering.toast(outcome.toast);
  if (answering.via !== "text" && prompt != null) {
    await edit(chatId, Number(prompt), shown);
    return;
  }
  await reply(chatId, outcome.said);
  if (prompt != null) await edit(chatId, Number(prompt), shown);
}

// A failure that changed nothing: said, and the question keeps its buttons
// to be answered again.
export async function notSettled(chatId: number, answering: Answering, text: string): Promise<void> {
  if (answering.via === "tap") await answering.toast(text);
  else await reply(chatId, text);
}

// "Cancelled · …" for a proposal with buttons.
function cancelledLine(row: { kind: string; payload: Record<string, unknown> }): string {
  if (row.kind === "trade" || row.kind === "trade_undo") return `Cancelled · ${tradeDropSummary(row.payload as TradePayload, row.kind)}`;
  if (row.kind === "account_balances") return `Cancelled · ${proposalSummary(row)}`;
  return `Cancelled · ${proposalLine(row.kind, row.payload ?? {})}`;
}

// A proposal with buttons that was settled before this answer came: by an
// earlier answer, or by lapsing.
export function settledOutcome(row: ProposalRow): Settled {
  if (row.kind === "autopay_payment") {
    if (row.status === "applied") return autopayOutcome(row, { outcome: "applied", result: row.result });
    const closed = ((row.result as { skipped?: Array<{ reason?: string }> } | null)?.skipped ?? [])[0]?.reason === "not_autopay"
      ? proposalOutcomeMessage({ outcome: "not_autopay", skipped: (row.result as { skipped?: unknown }).skipped })
      : autopayClosedMessage(row);
    return { said: closed, toast: closed };
  }
  if (row.status === "applied") {
    if (row.kind === "trade" || row.kind === "trade_undo") {
      const effect = ((row.result ?? {}) as { effect?: Record<string, unknown> }).effect ?? {};
      const undo = row.kind === "trade_undo";
      return { said: tradeSavedMessage(row.payload as TradePayload, effect, { repeat: true, undo }), shown: tradeSavedMessage(row.payload as TradePayload, effect, { repeat: false, undo }), toast: undo ? "Already undone." : "Already recorded." };
    }
    if (row.kind === "account_balances") {
      if (!row.result) return { said: `Already recorded · ${proposalSummary(row)}`, toast: "Already recorded." };
      return { said: balancesOutcome(row, { outcome: "applied", result: row.result }), shown: balancesOutcome(row, { outcome: "applied", ...row.result }), toast: "Already recorded." };
    }
    // Applied with no answer kept: recorded, as the proposal showed it.
    if (!row.result) {
      const what = proposalLine(row.kind, row.payload ?? {});
      return { said: `Already recorded · ${what}`, shown: `✓ ${what}`, toast: "Already recorded." };
    }
    const done = appliedLine(row.result as { kind?: string; applied?: Array<Record<string, unknown>> });
    if (!done) return { said: notRecordedLine(row.kind), toast: notRecordedLine(row.kind) };
    return { said: `Already recorded · ${done.what}`, shown: done.line, toast: "Already recorded." };
  }
  if (row.status === "cancelled") return { said: cancelledLine(row), toast: "Already cancelled." };
  if (row.kind === "trade" || row.kind === "trade_undo") {
    const lapsed = "That one wasn't saved: it changed or lapsed. Send the trade again if it still holds.";
    return { said: lapsed, shown: `${cancelledLine(row)} · not saved`, toast: "Not saved: it changed or lapsed. Send it again." };
  }
  return { said: LAPSED_TOAST, shown: `${cancelledLine(row)} · lapsed`, toast: LAPSED_TOAST };
}

const AUTOPAY_GONE = "Couldn't record that: the bill isn't set up any more.";

// A month-end check-in (checks/balanceCheckin.ts): All unchanged is its
// balance proposal, answered only by the button or the balances, never a
// "yes", "no" or 👍 (the revamp review).
export function isCheckinProposal(row: { kind: string; payload: unknown }): boolean {
  return row.kind === "account_balances" && Boolean((row.payload as { checkin?: unknown } | null)?.checkin);
}

export const CHECKIN_ANSWER_HINT = 'Tap All unchanged, or reply with what changed, like "Bank 10,500".';

// A balance proposal's outcome. A check-in's names each account as the
// check-in did ("Bank (Sam)"), and its All unchanged leaves out a balance
// never set: the outcome says so, a line each.
function balancesOutcome(proposal: { kind: string; payload: Record<string, unknown> }, data: Record<string, unknown>): string {
  if (!isCheckinProposal(proposal)) return proposalOutcomeMessage(data);
  const items = (proposal.payload.items as Array<{ account_id?: string; label?: string }> | undefined) ?? [];
  const labels = new Map(items.filter((i) => i.account_id && i.label).map((i) => [String(i.account_id), String(i.label)]));
  const neverSet = (proposal.payload.never_set as string[] | undefined) ?? [];
  return [proposalOutcomeMessage(data, labels), ...neverSet.map((name) => `Not confirmed · ${name} has no balance yet: reply with it.`)].join("\n");
}

// What applying an autopay bill did, from the database's answer: recorded
// (or in Rokda before), off autopay or changed since it was asked, or its
// question closed.
function autopayOutcome(proposal: ProposalRow, data: Record<string, unknown>): Settled {
  const outcome = String(data.outcome ?? "");
  if (outcome === "expired") return { said: autopayClosedMessage(proposal), toast: "Nothing to do: it's recorded, or its month has passed." };
  if (outcome === "not_autopay" || outcome === "changed") {
    const said = proposalOutcomeMessage(data);
    return { said, toast: said };
  }
  if (outcome !== "applied") return { said: "Couldn't find that any more. Nothing recorded.", toast: "Couldn't find that any more. Nothing recorded." };
  const repeat = data.result != null;
  const bill = (((repeat ? data.result : data) as ProposalResult).applied ?? [])[0] as (ProposalItem & { next_due?: string | null }) | undefined;
  if (!bill) return { said: AUTOPAY_GONE, toast: AUTOPAY_GONE };
  const before = repeat || bill.already_recorded === true;
  return { said: before ? `Already recorded · ${autopayWhat(bill)}` : autopayRecordedLine(bill), shown: autopayRecordedLine(bill), toast: before ? "Already recorded." : "Recorded." };
}

// What applying a transfer or goal contribution did, from the database's
// answer: recorded (or recorded before), or settled some other way since.
function appliedOutcome(proposal: ProposalRow, data: Record<string, unknown>): Settled {
  const outcome = String(data.outcome ?? "");
  if (outcome === "cancelled" || outcome === "expired") return settledOutcome({ ...proposal, status: outcome });
  if (outcome !== "applied") return { said: "Couldn't find that any more. Nothing recorded — send it again if it holds.", toast: "Couldn't find that any more. Nothing recorded." };
  const repeat = data.result != null;
  if (proposal.kind === "account_balances") {
    const said = balancesOutcome(proposal, data);
    return { said, shown: repeat ? balancesOutcome(proposal, { outcome: "applied", ...(data.result as Record<string, unknown>) }) : said, toast: repeat ? "Already recorded." : "Recorded." };
  }
  const done = appliedLine((repeat ? data.result : data) as { kind?: string; applied?: Array<Record<string, unknown>> });
  if (!done) return { said: notRecordedLine(proposal.kind), toast: notRecordedLine(proposal.kind) };
  const before = repeat || done.already;
  return { said: before ? `Already recorded · ${done.what}` : done.line, shown: done.line, toast: before ? "Already recorded." : "Recorded." };
}


export async function decideProposal(
  chatId: number,
  memberId: string,
  proposal: ProposalRow,
  decision: "apply" | "cancel",
  again: { householdId: string; updateId: unknown } | null = null,
  answering: Answering = TYPED,
): Promise<void> {
  if (proposal.kind === "dividends_received") {
    await decideDividends(chatId, memberId, proposal, decision, answering);
    return;
  }
  const trade = proposal.kind === "trade" || proposal.kind === "trade_undo";
  const buttons = BUTTON_KINDS.has(proposal.kind);
  if (decision === "cancel") {
    const { data, error } = await supabase
      .from("bot_proposals")
      .update({ status: "cancelled", decided_at: new Date().toISOString() })
      .eq("id", proposal.id)
      .eq("member_id", memberId)
      .eq("status", "proposed")
      .select(PROPOSAL_COLUMNS);
    if (error) {
      if (buttons) await notSettled(chatId, answering, "Couldn't cancel that. Nothing changed — try again in a minute.");
      else await reply(chatId, "I couldn't drop that just now. Nothing has been changed; try again in a moment.");
      return;
    }
    if (data?.length) {
      if (buttons) await settleQuestion(chatId, proposal, answering, { said: cancelledLine(proposal), toast: "Cancelled." });
      else await reply(chatId, `Dropped ${proposalSummary(proposal)}. Nothing was changed.`);
      return;
    }
    // Decided in between, by a "yes" a moment earlier or by lapsing.
    const { data: fresh, error: freshError } = await supabase.from("bot_proposals").select(PROPOSAL_COLUMNS).eq("id", proposal.id).maybeSingle();
    const now = (fresh as ProposalRow | null) ?? proposal;
    // Not read, or read as still waiting: what became of it is not known, so
    // the question is left as it is rather than said to be cancelled.
    if (buttons && (freshError || now.status === "proposed")) await notSettled(chatId, answering, "Couldn't cancel that. Nothing changed — try again in a minute.");
    else if (buttons) await settleQuestion(chatId, proposal, answering, settledOutcome(now));
    else await reply(chatId, decidedProposalMessage(now));
    return;
  }

  const { data, error } = await supabase.rpc("apply_bot_proposal", { p_proposal_id: proposal.id, p_member_id: memberId });
  const autopay = proposal.kind === "autopay_payment";
  if (error || !data || typeof data !== "object") {
    // Applying is one transaction and repeatable, so asking for the same
    // answer again is safe whether or not this attempt got through.
    if (buttons || autopay) await notSettled(chatId, answering, RECORD_FAILED);
    else await reply(chatId, 'Couldn\'t confirm that. Reply "yes" to it again in a minute.');
    return;
  }
  if (trade) {
    await tradeDecided(chatId, memberId, proposal, data as Record<string, unknown>, again, answering);
    return;
  }
  if (autopay) {
    const settled = autopayOutcome(proposal, data as Record<string, unknown>);
    await settleQuestion(chatId, proposal, answering, settled);
    // Recorded, or off autopay for good: every other copy of the question
    // (each morning's, in each chat it went to) turns too, so none still
    // offers Paid. A bill changed since stays open, to be asked again
    // tomorrow; one that expired was closed by another answer, whose copies
    // already say what it recorded.
    const outcome = String((data as Record<string, unknown>).outcome);
    if (outcome === "applied" || outcome === "not_autopay") await settleAutopayCopies(chatId, proposal, answering, settled.shown ?? settled.said);
    return;
  }
  if (buttons) {
    await settleQuestion(chatId, proposal, answering, appliedOutcome(proposal, data as Record<string, unknown>));
    return;
  }
  await reply(chatId, proposalOutcomeMessage(data as Record<string, unknown>));
}


// A tap on a proposal's Record (or Save) or Cancel, or an autopay bill's
// Paid, Not yet or Other amount (proposalWords.ts). Only the member it was
// proposed to, on the message that asked about it, can answer it (an
// autopay bill on any morning's question about it); anything that does not
// check out changes nothing. Always answered, so Telegram stops the button's
// spinner.
export async function handleProposalTap(callback: Record<string, unknown>, decision: "apply" | "cancel" | "not_yet" | "other_amount", proposalId: string, updateId: unknown): Promise<Response> {
  const from = callback.from as { id?: number } | undefined;
  const message = callback.message as { message_id?: number; chat?: Record<string, unknown> } | undefined;
  const chatId = message?.chat?.id as number | undefined;
  const messageId = message?.message_id;
  const toast = (text = "", alert = false) => tgCall("answerCallbackQuery", { callback_query_id: callback.id, ...(text ? { text } : {}), ...(alert ? { show_alert: true } : {}) }).catch(() => null);
  if (!from?.id || !chatId || !messageId || !isPrivateChat(message?.chat) || chatId !== from.id) {
    await toast();
    return new Response("ok");
  }
  const { data: member, error: memberError } = await supabase.from("household_members").select("id, household_id").eq("telegram_user_id", from.id).maybeSingle();
  const { data: found, error } = member
    ? await supabase.from("bot_proposals").select(`${PROPOSAL_COLUMNS}, chat_id`).eq("id", proposalId).eq("household_id", member.household_id).eq("member_id", member.id).maybeSingle()
    : { data: null, error: null };
  if (memberError || error) {
    await toast("Couldn't check that just now. Nothing changed — try again in a minute.");
    return new Response("ok");
  }
  const row = found as (ProposalRow & { chat_id: number | string | null }) | null;
  const autopay = row?.kind === "autopay_payment";
  const dividends = row?.kind === "dividends_received";
  if (!member || !row || !(BUTTON_KINDS.has(row.kind) || autopay || dividends)) {
    await toast("That isn't one of yours.");
    return new Response("ok");
  }
  const askedHere = Number(row.prompt_message_id) === messageId ||
    (autopay && ((row.payload?.asked_message_ids as number[] | undefined) ?? []).map(Number).includes(messageId));
  if (Number(row.chat_id) !== chatId || !askedHere) {
    await toast("Use the latest message about it.");
    return new Response("ok");
  }
  const answering: Answering = { via: "tap", toast, messageId };
  if (autopay) {
    // Answered already, or its cycle over: said so, whatever was tapped.
    if (row.status !== "proposed") {
      await settleQuestion(chatId, row, answering, settledOutcome(row));
      return new Response("ok");
    }
    if (Date.parse(String(row.expires_at)) <= Date.now()) {
      const closed = autopayClosedMessage(row);
      await settleQuestion(chatId, row, answering, { said: closed, toast: closed });
      return new Response("ok");
    }
    if (decision === "other_amount") await toast(AUTOPAY_OTHER_AMOUNT, true);
    else if (decision === "apply" || decision === "not_yet") await decideAutopay(chatId, member.id, row, decision === "apply" ? "paid" : "not_yet", null, answering);
    else await toast();
    return new Response("ok");
  }
  if (dividends) {
    if (row.status !== "proposed") {
      const said = decidedProposalMessage(row);
      await settleQuestion(chatId, row, answering, { said, toast: said.split("\n")[0] });
    } else if (decision === "not_yet") await dividendsNotYet(chatId, member.id, row, answering);
    else if (decision === "apply" || decision === "cancel") await decideDividends(chatId, member.id, row, decision, answering);
    else await toast();
    return new Response("ok");
  }
  if (decision !== "apply" && decision !== "cancel") {
    await toast();
    return new Response("ok");
  }
  if (row.status !== "proposed") {
    if (await previewTradeAgain(chatId, member, row, updateId)) {
      await toast("Here it is again.");
      return new Response("ok");
    }
    await settleQuestion(chatId, row, answering, settledOutcome(row));
    return new Response("ok");
  }
  await decideProposal(chatId, member.id, row, decision, { householdId: member.household_id as string, updateId }, answering);
  return new Response("ok");
}


// A statement's trade asked again is still recorded as the statement's.
const statementSource = (row: ProposalRow): { source?: "statement" } => row.payload?.source === "statement" ? { source: "statement" } : {};

// What an answer to a trade did. Saved: what was saved, from what the
// database returned. The holding changed, or its fund was confirmed, since the
// member was shown it (stale), or the confirmation lapsed: nothing was saved,
// and the trade is previewed and confirmed again with today's figures, never
// applied with the old ones. Refused: why, in the same words as a refused preview. Each turns
// the question into what became of it, as every proposal with buttons does.
export async function tradeDecided(
  chatId: number,
  memberId: string,
  proposal: ProposalRow,
  data: Record<string, unknown>,
  again: { householdId: string; updateId: unknown } | null,
  answering: Answering = TYPED,
): Promise<void> {
  const payload = proposal.payload as TradePayload & { draft?: TradeDraft };
  const outcome = String(data.outcome ?? "");
  const undo = proposal.kind === "trade_undo";
  const name = payload.holding_name ?? "That holding";
  if (outcome === "applied") {
    const repeat = data.result != null;
    const effect = ((data.result ?? data) as { effect?: Record<string, unknown> }).effect ?? {};
    const toast = undo ? (repeat ? "Already undone." : "Undone.") : (repeat ? "Already recorded." : "Recorded.");
    await settleQuestion(chatId, proposal, answering, { said: tradeSavedMessage(payload, effect, { repeat, undo }), shown: tradeSavedMessage(payload, effect, { repeat: false, undo }), toast });
    return;
  }
  if (outcome === "refused") {
    const why = tradeRefusal(String(data.error ?? ""), { holdingName: name, units: Number(payload.units) || undefined });
    await settleQuestion(chatId, proposal, answering, { said: why, toast: why });
    return;
  }
  if (outcome === "stale" || outcome === "expired") {
    const fund = data.error === "fund_confirmed_since";
    const lead = outcome === "stale"
      ? `${fund ? `The balance of ${name}'s broker funds account was confirmed` : `${name} changed`} since I asked, so nothing was ${undo ? "undone" : "saved"}.`
      : `That confirmation lapsed, so nothing was ${undo ? "undone" : "saved"}.`;
    const shown = `${cancelledLine(proposal)} · ${outcome !== "stale" ? "lapsed" : fund ? "fund confirmed since" : "changed since"}`;
    if (!undo && payload.draft && again) {
      await settleQuestion(chatId, proposal, answering, { said: `${lead} Here it is again with today's figures:`, shown, toast: `${fund ? "The fund's balance was confirmed since" : "It changed since"}. Here it is again.` });
      // Kept with the update, so a delivery Telegram sends again (the new
      // preview failed to send) knows to preview it again (previewTradeAgain).
      await recordAnswerTarget(again.updateId, { kind: "proposal", id: proposal.id });
      await proposeTrade(chatId, { id: memberId, household_id: again.householdId }, payload.draft, again.updateId, statementSource(proposal));
      return;
    }
    await settleQuestion(chatId, proposal, answering, { said: `${lead} Send it again if it still holds.`, shown, toast: `${lead} Send it again if it still holds.` });
    return;
  }
  if (outcome === "cancelled") {
    await settleQuestion(chatId, proposal, answering, settledOutcome({ ...proposal, status: "cancelled" }));
    return;
  }
  const said = proposalOutcomeMessage(data);
  await settleQuestion(chatId, proposal, answering, { said, toast: said });
}


// A trade answered yes that came back stale or lapsed is settled, and then
// previewed again with today's figures (tradeDecided). When that preview
// fails to send, Telegram delivers the answer again and finds the trade
// already settled: without this it was only told so, and the member never
// saw the new preview (the review of the bot). Only an answer this update
// was already about is previewed again, and sendProposal finds a preview
// this update already made, so it is never asked twice.
export async function previewTradeAgain(chatId: number, member: { id: string; household_id: string }, row: ProposalRow, updateId: unknown): Promise<boolean> {
  const draft = (row.payload as { draft?: TradeDraft } | null)?.draft;
  if (row.kind !== "trade" || row.status !== "expired" || !draft) return false;
  const before = await recordedAnswerTarget(updateId);
  if (before?.kind !== "proposal" || before.id !== row.id) return false;
  await proposeTrade(chatId, member, draft, updateId, statementSource(row));
  return true;
}


// Every copy of an autopay question about one bill's cycle, in every chat it
// went to (each member is asked their own, every morning until answered),
// turns into what became of it. The copy already turned by this answer is
// left as it is.
async function settleAutopayCopies(chatId: number, proposal: ProposalRow, answering: Answering, text: string): Promise<void> {
  const done = answering.via !== "text" && answering.messageId != null ? answering.messageId : proposal.prompt_message_id;
  const recurringId = proposal.payload?.recurring_id;
  const dueDate = proposal.payload?.due_date;
  if (!recurringId || !dueDate) return;
  const { data: own } = await supabase.from("bot_proposals").select("household_id").eq("id", proposal.id).maybeSingle();
  const householdId = (own as { household_id?: string } | null)?.household_id;
  if (!householdId) return;
  const { data } = await supabase
    .from("bot_proposals")
    .select("id, chat_id, payload, prompt_message_id")
    .eq("household_id", householdId)
    .eq("kind", "autopay_payment")
    .contains("payload", { recurring_id: recurringId, due_date: dueDate });
  for (const copy of (data ?? []) as Array<{ chat_id: number | string; payload: Record<string, unknown> | null; prompt_message_id: number | null }>) {
    const ids = new Set([...(((copy.payload?.asked_message_ids as number[] | undefined) ?? []).map(Number)), ...(copy.prompt_message_id != null ? [Number(copy.prompt_message_id)] : [])]);
    for (const id of ids) {
      if (Number(copy.chat_id) === chatId && id === Number(done)) continue;
      await edit(Number(copy.chat_id), id, text);
    }
  }
}


// An autopay question that can no longer be answered: someone else confirmed
// it, or its cycle passed.
export function autopayClosedMessage(row: { payload: Record<string, unknown> }): string {
  const name = String(row.payload?.name ?? "That bill");
  const due = row.payload?.due_date ? ` for ${day(String(row.payload.due_date))}` : "";
  return `Nothing to do: ${name}${due} is recorded already, or its month has passed.`;
}


// An answer to an autopay question, typed, a reaction or a tap (Paid, Not
// yet). "paid" records the bill, at the amount the member gave if they gave
// one, and the question becomes its tick line. "not yet" leaves the question
// as it is, buttons and all: the bot asks again tomorrow morning, and a
// "paid" later today still counts.
export async function decideAutopay(
  chatId: number,
  memberId: string,
  proposal: ProposalRow,
  decision: "paid" | "not_yet",
  amount: number | null = null,
  answering: Answering = TYPED,
): Promise<void> {
  if (proposal.status !== "proposed") {
    if (answering.via === "text") await reply(chatId, decidedProposalMessage(proposal));
    else await settleQuestion(chatId, proposal, answering, settledOutcome(proposal));
    return;
  }
  // Its cycle over: tomorrow asks about the next one, so "not yet" is not
  // promised another question about this one.
  if (decision === "not_yet" && Date.parse(String(proposal.expires_at)) <= Date.now()) {
    const closed = autopayClosedMessage(proposal);
    await settleQuestion(chatId, proposal, answering, { said: closed, toast: closed });
    return;
  }
  if (decision === "not_yet") {
    await supabase
      .from("bot_proposals")
      .update({ payload: { ...proposal.payload, not_yet_on: householdToday() } })
      .eq("id", proposal.id)
      .eq("status", "proposed");
    const notYet = autopayNotYetMessage(String(proposal.payload?.name ?? "That bill"));
    if (answering.via === "tap") await answering.toast(notYet);
    else await reply(chatId, notYet);
    return;
  }
  let row = proposal;
  if (amount != null && amount > 0 && amount !== Number(proposal.payload?.amount)) {
    // The member said what went out. What is saved is what they said.
    const payload = { ...proposal.payload, amount, scheduled_amount: proposal.payload?.amount };
    const { error } = await supabase.from("bot_proposals").update({ payload }).eq("id", proposal.id).eq("status", "proposed");
    if (error) {
      await reply(chatId, `I couldn't record that amount just now. Nothing has been saved; reply "paid ${amount}" again in a moment.`);
      return;
    }
    row = { ...proposal, payload };
  }
  await decideProposal(chatId, memberId, row, "apply", null, answering);
}
