// Part of the Telegram webhook (index.ts), split out by responsibility in
// the round 2 cleanup (SHR-383). Moved, not changed.
import { householdDay, householdToday } from "../../_shared/applib/day.js";
import { statementAlreadySettledMessage, statementAnswer, statementAskDue, statementDoneMessage, statementLookupFailedMessage, statementNotSavedMessage, statementNotYetMessage, statementQuestion, statementSentMessage } from "../../_shared/applib/statementReminder.js";
import { closedStatementDates, isoDay, statementDueDate, statementPeriodStart } from "../../_shared/applib/statements.js";
import { isPrivateChat } from "../../_shared/applib/telegramChat.js";
import { edit, encodeChoice, type Keyboard } from "../choices.ts";
import { openProposals } from "../confirmations.ts";
import { APP_URL, supabase } from "../env.ts";
import { reply, tgCall } from "../transport.ts";
import { prefEnabled, telegramPrefsMap } from "./recipients.ts";

// ---------------------------------------------------------------------------
// Card statements wait to be reconciled (docs/decisions.md, "A statement is
// reconciled, and Rokda records it")
// ---------------------------------------------------------------------------
//
// The morning after a card's statement closes, the check asks whether it has
// been reconciled, and reminds once before the payment is due
// (statementAskDue), unless a member says it has been, or a reconciliation is
// recorded some other way, or the next statement closes. The statement's own row in statement_reconciliations
// holds the state: no proposal, because nothing is applied on a "yes" except
// marking the statement done.
//
// Each question is kept with the chat and member it was sent to
// (asked_prompts). Telegram numbers messages per chat, so a message id alone
// names a message in every member's chat at once: an answer counts only from
// the chat the question was asked in.

export type StatementPrompt = { chat_id: number; message_id: number; member_id: string };

export type StatementRow = {
  id: string;
  household_id: string;
  account_id: string;
  statement_date: string;
  due_date: string | null;
  status: string;
  asked_prompts: StatementPrompt[] | null;
  last_asked_on: string | null;
  accounts?: { name?: string } | null;
};

export const STATEMENT_COLUMNS = "id, household_id, account_id, statement_date, due_date, status, asked_prompts, last_asked_on, accounts(name)";

// Under a statement's question (the revamp, phase 8c; review T11): Checked
// marks it done, and Open Month end, once the app's address is set, opens
// where open statements are listed.
export function statementKeyboard(statementId: string): Keyboard {
  return {
    inline_keyboard: [[
      { text: "Checked", callback_data: encodeChoice("S", statementId) },
      ...(APP_URL ? [{ text: "Open Month end", url: `${APP_URL}/money?tab=monthend` }] : []),
    ]],
  };
}


export async function runStatementCheck(): Promise<{ checked: number; asked: number }> {
  const now = new Date();
  const today = householdDay(now);
  const todayStr = householdToday(now);
  const [{ data: cards }, prefs] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, household_id, name, owner_member_id, is_shared, statement_day, due_day")
      .eq("type", "credit_card")
      .is("archived_at", null)
      .not("statement_day", "is", null),
    telegramPrefsMap(),
  ]);

  let checked = 0;
  let asked = 0;
  for (const card of (cards ?? []) as Array<{ id: string; household_id: string; name: string; owner_member_id: string | null; is_shared: boolean; statement_day: number; due_day: number | null }>) {
    if (!prefEnabled(prefs, card.household_id, "statement_enabled")) continue;
    const [close] = closedStatementDates(card.statement_day, today, 1);
    if (!close) continue;
    checked++;
    try {
      const statementDate = isoDay(close);
      const due = card.due_day ? statementDueDate(close, card.due_day) : null;
      // 23505 on the insert means another run created it first; either way
      // the row is read back below.
      await supabase.from("statement_reconciliations").insert({
        household_id: card.household_id,
        account_id: card.id,
        statement_date: statementDate,
        period_start: isoDay(statementPeriodStart(card.statement_day, close)),
        due_date: due ? isoDay(due) : null,
      });
      const { data: found, error } = await supabase
        .from("statement_reconciliations")
        .select(STATEMENT_COLUMNS)
        .eq("account_id", card.id)
        .eq("statement_date", statementDate)
        .maybeSingle();
      const row = found as StatementRow | null;
      if (error || !row || row.status !== "waiting") continue;
      const ask = statementAskDue({ statementDate: row.statement_date, dueDate: row.due_date, lastAskedOn: row.last_asked_on }, todayStr);
      if (!ask) continue;

      const { data: members } = await supabase
        .from("household_members")
        .select("id, telegram_user_id")
        .eq("household_id", card.household_id);
      const recipients = ((members ?? []) as Array<{ id: string; telegram_user_id: number | null }>)
        .filter((m) => m.telegram_user_id != null && (card.is_shared || !card.owner_member_id || m.id === card.owner_member_id));
      const text = statementQuestion({ cardName: card.name, statementDate, dueDate: row.due_date }, { reminder: ask === "reminder", today: todayStr });
      const sent: StatementPrompt[] = [];
      for (const m of recipients) {
        try {
          const chatId = Number(m.telegram_user_id);
          const messageId = await reply(chatId, text, statementKeyboard(row.id));
          if (messageId != null) sent.push({ chat_id: chatId, message_id: messageId, member_id: m.id });
        } catch {
          // One member unreachable must not stop the other.
        }
      }
      if (sent.length === 0) continue;
      // A question is only answerable once it is tied to its statement: a
      // reply or a 👍 finds the statement by the question it answers. If that
      // can't be saved (one retry), or the statement stopped waiting while
      // the question went out, the question is withdrawn rather than left
      // where "done" would settle nothing, and tomorrow's run asks again
      // (QA, 17 October). Same rule as a bot proposal's question.
      const binding = { asked_prompts: [...(row.asked_prompts ?? []), ...sent], last_asked_on: todayStr, updated_at: new Date().toISOString() };
      const bind = () => supabase.from("statement_reconciliations").update(binding).eq("id", row.id).eq("status", "waiting").select("id");
      let bound = await bind();
      if (bound.error) bound = await bind();
      if (bound.error || !bound.data?.length) {
        for (const p of sent) await tgCall("deleteMessage", { chat_id: p.chat_id, message_id: p.message_id }).catch(() => {});
        continue;
      }
      asked++;
    } catch {
      // One card failing must never block the rest.
    }
  }
  return { checked, asked };
}


// The statement a message of the bot's asked about, if it was one: the
// question sent to this chat with this message id. "failed" when that could
// not be read, which is never taken as "not a statement question".
export type StatementLookup = { kind: "found"; row: StatementRow } | { kind: "none" } | { kind: "failed" };


export async function statementForPrompt(householdId: string, chatId: number, messageId: number | null): Promise<StatementLookup> {
  if (messageId == null) return { kind: "none" };
  const { data, error } = await supabase
    .from("statement_reconciliations")
    .select(STATEMENT_COLUMNS)
    .eq("household_id", householdId)
    .contains("asked_prompts", JSON.stringify([{ chat_id: chatId, message_id: messageId }]))
    .limit(2);
  if (error) return { kind: "failed" };
  const rows = (data ?? []) as StatementRow[];
  // A chat's message is one question, so two rows means something is wrong
  // with the records: nothing is settled on a guess.
  if (rows.length > 1) return { kind: "failed" };
  return rows.length === 1 ? { kind: "found", row: rows[0] } : { kind: "none" };
}


// Statements still waiting that the bot has asked this member about. A
// statement only the other member was asked about (their own card) is not
// this member's to answer with a bare "done".
export async function waitingStatements(householdId: string, memberId: string): Promise<{ rows: StatementRow[]; failed: boolean }> {
  const { data, error } = await supabase
    .from("statement_reconciliations")
    .select(STATEMENT_COLUMNS)
    .eq("household_id", householdId)
    .eq("status", "waiting")
    .contains("asked_prompts", JSON.stringify([{ member_id: memberId }]))
    .limit(10);
  if (error) return { rows: [], failed: true };
  return { rows: (data ?? []) as StatementRow[], failed: false };
}


// How an answer to a statement question reached the bot: typed, a reaction
// on the question, or a tap on Checked, which is answered with a toast.
export type StatementAnswering = { via: "text" } | { via: "reaction" } | { via: "tap"; toast: (text?: string) => Promise<unknown> };

const ALREADY_TOAST: Record<string, string> = { reconciled: "Reconciled already.", mismatch: "It doesn't match Rokda. See Month end." };

export async function decideStatement(chatId: number, memberId: string, row: StatementRow, decision: "done" | "not_yet" | "sent", answering: StatementAnswering = { via: "text" }): Promise<void> {
  const cardName = row.accounts?.name ?? "card";
  // An answer that settles nothing: said, and the questions keep Checked.
  const say = async (text: string) => {
    if (answering.via === "tap") await answering.toast(text);
    else await reply(chatId, text);
  };
  // Settled: every question asked about it, in each chat it went to, turns
  // into what it is now, so no Checked is left to tap. A typed answer also
  // gets it as a reply; a 👍 or a tap does not need one.
  // The tap is answered first, so Telegram stops the button's spinner before
  // the edits in each chat.
  // Only a question in the chat of the member it names is edited: the bot
  // asks each member in their own chat, so any other entry is not one it
  // sent (SHR-414). If the roster can't be read, nothing is edited.
  const settled = async (text: string, toast: string) => {
    if (answering.via === "tap") await answering.toast(toast);
    const { data: members } = await supabase.from("household_members").select("id, telegram_user_id").eq("household_id", row.household_id);
    const chatOf = new Map(((members ?? []) as Array<{ id: string; telegram_user_id: number | null }>).map((m) => [m.id, m.telegram_user_id]));
    for (const p of row.asked_prompts ?? []) {
      const chat = chatOf.get(p.member_id);
      if (chat == null || Number(chat) !== Number(p.chat_id)) continue;
      await edit(Number(p.chat_id), Number(p.message_id), text);
    }
    if (answering.via === "text") await reply(chatId, text);
  };
  if (decision === "not_yet") {
    await say(statementNotYetMessage(cardName));
    return;
  }
  // Handed over to be checked is not checked: the statement stays waiting,
  // and the bot keeps asking until someone says it is done.
  if (decision === "sent") {
    await say(statementSentMessage(cardName));
    return;
  }
  const now = new Date().toISOString();
  const { data: saved, error } = await supabase
    .from("statement_reconciliations")
    .update({ status: "confirmed", closed_at: now, closed_by_member_id: memberId, updated_at: now })
    .eq("id", row.id)
    .eq("status", "waiting")
    .select("id");
  // Thanked only for what was written. A refused write leaves it waiting,
  // and the member is told so rather than told it is done.
  if (error) {
    await say(statementNotSavedMessage());
    return;
  }
  if ((saved ?? []).length > 0) {
    await settled(statementDoneMessage(cardName, row.statement_date), "Checked.");
    return;
  }
  // Nothing written: it was no longer waiting (the other member answered, or
  // it was marked in the app). Say what it is now.
  const { data: current, error: readError } = await supabase.from("statement_reconciliations").select("status").eq("id", row.id).maybeSingle();
  const status = (current as { status?: string } | null)?.status;
  if (readError || !status || status === "waiting") {
    await say(statementNotSavedMessage());
    return;
  }
  await settled(statementAlreadySettledMessage(cardName, row.statement_date, status), ALREADY_TOAST[status] ?? "Checked already.");
}

// A tap on a statement question's Checked. Only on a question this member was
// asked, in their own chat, about the statement the button names; anything
// that does not check out changes nothing. Always answered, so Telegram stops
// the button's spinner.
export async function handleStatementTap(callback: Record<string, unknown>, statementId: string): Promise<Response> {
  const from = callback.from as { id?: number } | undefined;
  const message = callback.message as { message_id?: number; chat?: Record<string, unknown> } | undefined;
  const chatId = message?.chat?.id as number | undefined;
  const messageId = message?.message_id;
  const toast = (text = "") => tgCall("answerCallbackQuery", { callback_query_id: callback.id, ...(text ? { text } : {}) }).catch(() => null);
  if (!from?.id || !chatId || !messageId || !isPrivateChat(message?.chat) || chatId !== from.id) {
    await toast();
    return new Response("ok");
  }
  const { data: member, error } = await supabase.from("household_members").select("id, household_id").eq("telegram_user_id", from.id).maybeSingle();
  const found = member ? await statementForPrompt(member.household_id, chatId, messageId) : { kind: "none" as const };
  if (error || found.kind === "failed") {
    await toast(statementLookupFailedMessage());
    return new Response("ok");
  }
  const askedHere = found.kind === "found" && found.row.id === statementId &&
    (found.row.asked_prompts ?? []).some((p) => Number(p.chat_id) === chatId && Number(p.message_id) === messageId && p.member_id === member!.id);
  if (!member || found.kind !== "found" || !askedHere) {
    await toast("That isn't one of yours.");
    return new Response("ok");
  }
  await decideStatement(chatId, member.id, found.row, "done", { via: "tap", toast });
  return new Response("ok");
}

// A typed answer to a statement question. A reply to one of its messages is
// answered whatever it says that the reader understands. A bare message is
// only taken as an answer when it says "done", "reconciled" and the like
// (not a plain "yes", which the expense and proposal questions own), and
// only when exactly one statement this member was asked about is waiting and
// nothing else is.
export const STATEMENT_WORD = /\b(done|reconciled|checked|completed|complete|finished|sent|uploaded|shared)\b/i;


export async function handleStatementText(chatId: number, member: { id: string; household_id: string }, text: string, repliedTo: number | null): Promise<boolean> {
  const decision = statementAnswer(text);
  if (!decision) return false;
  if (repliedTo != null) {
    const found = await statementForPrompt(member.household_id, chatId, repliedTo);
    if (found.kind === "none") return false;
    if (found.kind === "failed") {
      await reply(chatId, statementLookupFailedMessage());
      return true;
    }
    await decideStatement(chatId, member.id, found.row, decision);
    return true;
  }
  if (!STATEMENT_WORD.test(text)) return false;
  const [waiting, open] = await Promise.all([waitingStatements(member.household_id, member.id), openProposals(member.household_id, member.id)]);
  if (waiting.failed) {
    await reply(chatId, statementLookupFailedMessage());
    return true;
  }
  if (waiting.rows.length === 0) return false;
  if (waiting.rows.length > 1 || open.rows.length > 0 || open.failed) {
    await reply(chatId, "I'm waiting on more than one answer. Reply to the statement message you mean.");
    return true;
  }
  await decideStatement(chatId, member.id, waiting.rows[0], decision);
  return true;
}
