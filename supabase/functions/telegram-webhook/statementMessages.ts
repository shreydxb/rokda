// A broker statement sent to the bot (SHR-372; share trades step 5;
// docs/decisions.md, "The bot checks a broker statement"). A spreadsheet
// download, or a photo captioned "holdings", is read (statementRead.ts),
// compared with the sender's holdings (statementCheck.ts), and answered with
// a summary and then one confirmation per difference, each the ordinary trade
// confirmation (proposeTrade) recorded with source "statement". The broker's
// cash, when shown, is offered last as the fund's balance on the statement's
// day, when it leaves nothing to record or fix and the fund has not moved
// since. What has moved since that day (a holding traded, a fund that took
// money) is listed, never compared (SHR-419). Nothing is saved here: every
// change waits for the sender's yes.
import { day } from "../_shared/applib/botFormat.js";
import { householdToday } from "../_shared/applib/day.js";
import { postToAiService } from "./ai.ts";
import { sendProposal } from "./confirmations.ts";
import { OPENROUTER_API_KEY, PARSE_MODEL, supabase, TELEGRAM_BOT_TOKEN } from "./env.ts";
import { allRowsOf, ReadFailed } from "./tools.ts";
import { compareStatement, draftFor, proposable, type StatementComparison, type StatementHolding, statementSummary } from "./statementCheck.ts";
import { isHoldingsCaption, isSpreadsheet, linesFromRows, readScreenshotBody, rowsOfFile, SCREENSHOT_PROMPT, type StatementRead } from "./statementRead.ts";
import { proposeTrade, TRADE_HOLDING_COLUMNS, TRADE_READ_FAILED } from "./tradeMessages.ts";
import { reply, telegramFetch, tgCall } from "./transport.ts";

// How many differences get a confirmation each; any more are listed to fix
// in the app, rather than a wall of messages.
export const STATEMENT_PROPOSALS = 10;

const STATEMENT_UNREADABLE = "Couldn't read the holdings on that. Nothing saved. Send a clearer screenshot, or the broker's holdings download.";

type Member = { id: string; household_id: string };
type TelegramMessage = Record<string, unknown>;

// What kind of statement a message carries, if any: a spreadsheet file, or a
// photo (or image file) captioned as holdings.
export function statementKind(message: TelegramMessage): { kind: "spreadsheet" | "screenshot"; fileId: string; fileName: string } | null {
  const caption = typeof message.caption === "string" ? message.caption : null;
  const doc = message.document as { file_id?: string; file_name?: string; mime_type?: string } | undefined;
  if (doc?.file_id && isSpreadsheet(doc.file_name)) return { kind: "spreadsheet", fileId: doc.file_id, fileName: String(doc.file_name) };
  if (!isHoldingsCaption(caption)) return null;
  const photos = message.photo as Array<{ file_id: string }> | undefined;
  if (photos?.length) return { kind: "screenshot", fileId: photos[photos.length - 1].file_id, fileName: "screenshot.jpg" };
  if (doc?.file_id && String(doc.mime_type ?? "").startsWith("image/")) return { kind: "screenshot", fileId: doc.file_id, fileName: String(doc.file_name ?? "screenshot") };
  return null;
}

// The file's bytes and type, or null when Telegram won't hand it over (too
// big for a bot): the message then goes the way any other file does.
async function download(fileId: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const info = await tgCall("getFile", { file_id: fileId }) as { ok?: boolean; result?: { file_path?: string } };
  const filePath = info?.result?.file_path;
  if (!filePath) return null;
  const res = await telegramFetch(`https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${filePath}`, undefined, "statement download");
  if (!res.ok) throw new Error(`telegram statement download failed (${res.status})`);
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? "image/jpeg" };
}

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

async function readScreenshot(bytes: Uint8Array, mime: string, member: Member): Promise<StatementRead | null> {
  if (!OPENROUTER_API_KEY || bytes.length > 15_000_000) return null;
  const content = [
    { type: "text", text: SCREENSHOT_PROMPT },
    { type: "image_url", image_url: { url: `data:${mime.startsWith("image/") ? mime : "image/jpeg"};base64,${base64(bytes)}` } },
  ];
  try {
    // Logged as a parse, as a receipt's reading is (telegram_call_log).
    const body = await postToAiService(
      "parse_intake",
      { model: PARSE_MODEL, messages: [{ role: "user", content }], response_format: { type: "json_object" } },
      member.household_id,
      member.id,
    );
    const raw = body?.choices?.[0]?.message?.content;
    return typeof raw === "string" ? readScreenshotBody(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

// The broker the statement is from: the fund most of its matched holdings
// pay from. Null when none matched, and then nothing is said to be missing
// from it, since there is no telling which broker's holdings to look at.
export function statementFund(c: StatementComparison): string | null {
  const counts = new Map<string, number>();
  for (const h of c.matched) if (h.funds_account_id) counts.set(h.funds_account_id, (counts.get(h.funds_account_id) ?? 0) + 1);
  let best: string | null = null;
  for (const [id, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = id;
  return best;
}

// Whether the fund has moved on or after the statement's day: a trade through
// it, a dividend paid into it, or a balance confirmed since. Its balance now
// then holds money the statement's cash doesn't, and setting it would lose
// that money, so the cash is not offered (SHR-419).
async function fundMovedSince(
  fund: { id: string; balance_as_of: string | null },
  statementDay: string,
  since: Array<{ kind: string; funds_account_id: string | null }>,
  householdId: string,
): Promise<boolean> {
  // The household's days are Dubai's, four hours ahead of UTC all year.
  if (fund.balance_as_of && new Date(fund.balance_as_of) >= new Date(`${statementDay}T00:00:00+04:00`)) return true;
  // Only a buy or a sale moves money, and only they carry a fund
  // (holding_trades_fund_by_kind).
  if (since.some((t) => (t.kind === "buy" || t.kind === "sell") && t.funds_account_id === fund.id)) return true;
  const paidIn = await allRowsOf("holding_dividends", () =>
    supabase.from("holding_dividends").select("id").eq("household_id", householdId).eq("paid_into_account_id", fund.id).gte("credited_on", statementDay)
      .order("id")
  );
  return paidIn.length > 0;
}

/**
 * Handles a message that carries a holdings statement. Returns false when it
 * carries none (or a spreadsheet that turns out not to be one), for the
 * message to go on as any other would.
 */
export async function handleStatementMessage(chatId: number, member: Member, message: TelegramMessage, updateId: unknown): Promise<boolean> {
  const kind = statementKind(message);
  if (!kind) return false;
  const file = await download(kind.fileId);
  if (!file) return false;

  let read: StatementRead | null;
  if (kind.kind === "spreadsheet") {
    try {
      read = linesFromRows(await rowsOfFile(file.bytes, kind.fileName));
    } catch {
      read = null;
    }
    // Not a holdings download (a bank export, say): kept like any file.
    if (!read) return false;
  } else {
    read = await readScreenshot(file.bytes, file.contentType, member);
  }
  if (!read || read.lines.length === 0) {
    await reply(chatId, STATEMENT_UNREADABLE);
    return true;
  }

  const today = householdToday();
  // A statement dated after today has been misread; its trades are dated
  // today, as is one that shows no day.
  const tradeDate = read.asOf && read.asOf <= today ? read.asOf : today;

  let holdings: StatementHolding[];
  let funds: Array<{ id: string; name: string; type: string; currency: string; balance: number | null; balance_as_of: string | null }>;
  // Trades dated on or after the statement's day, which it may not show: a
  // broker's holdings can leave out the day's own trades.
  let since: Array<{ holding_id: string; kind: string; funds_account_id: string | null }>;
  try {
    holdings = (await allRowsOf<StatementHolding>("holdings", () =>
      supabase.from("holdings").select(`${TRADE_HOLDING_COLUMNS}, avg_price`).eq("household_id", member.household_id).order("id")
    )).map((h) => ({
      ...h,
      trades_version: Number(h.trades_version ?? 0),
      quantity: h.quantity === null || h.quantity === undefined ? null : Number(h.quantity),
      current_price: h.current_price === null || h.current_price === undefined ? null : Number(h.current_price),
      avg_price: h.avg_price === null || h.avg_price === undefined ? null : Number(h.avg_price),
    }));
    funds = await allRowsOf("accounts", () =>
      supabase.from("accounts").select("id, name, type, currency, balance, balance_as_of").eq("household_id", member.household_id).eq("type", "broker_funds")
        .is("archived_at", null).order("id")
    );
    since = await allRowsOf("holding_trades", () =>
      supabase.from("holding_trades").select("id, holding_id, kind, funds_account_id").eq("household_id", member.household_id).gte("trade_date", tradeDate)
        .order("id")
    );
  } catch (err) {
    if (!(err instanceof ReadFailed)) throw err;
    await reply(chatId, TRADE_READ_FAILED);
    return true;
  }

  const compared = compareStatement(read.lines, holdings, member.id, new Set(since.map((t) => t.holding_id)));
  const fundId = statementFund(compared);
  // A statement covers one broker: what the member holds elsewhere is not
  // missing from it.
  compared.notOnStatement = fundId ? compared.notOnStatement.filter((h) => h.funds_account_id === fundId) : [];
  const fund = fundId ? funds.find((f) => f.id === fundId) ?? null : null;
  const cash = read.cash && fund && read.cash.currency === fund.currency ? read.cash : null;
  // A fund that moved since keeps its balance, whatever else is left. The
  // cash also holds every trade behind the statement's differences and the
  // lines left for the app (bar a different average alone, which moves no
  // money). Offered beside them, whichever was confirmed first would throw
  // the other out, so it waits and is set in the app once they are done.
  let cashHeld: "pending" | "moved" | null = null;
  if (cash && fund) {
    try {
      if (await fundMovedSince(fund, tradeDate, since, member.household_id)) cashHeld = "moved";
    } catch (err) {
      if (!(err instanceof ReadFailed)) throw err;
      await reply(chatId, TRADE_READ_FAILED);
      return true;
    }
    if (!cashHeld && (compared.differences.length > 0 || compared.unexplained.some((u) => u.reason !== "average_only"))) cashHeld = "pending";
  }

  await reply(
    chatId,
    statementSummary(compared, { asOf: day(tradeDate, today), shown: STATEMENT_PROPOSALS, cash, cashHeld, partial: kind.kind === "screenshot" }),
  );

  const ref = typeof updateId === "number" ? String(updateId) : null;
  const shown = proposable(compared).slice(0, STATEMENT_PROPOSALS);
  for (const [i, diff] of shown.entries()) {
    await proposeTrade(chatId, member, draftFor(diff, member.id, tradeDate), updateId, {
      source: "statement",
      proposalRef: ref ? `${ref}:s${i}` : undefined,
    });
  }
  if (cash && fund && !cashHeld) {
    const old = fund.balance === null ? null : Number(fund.balance);
    await sendProposal(
      chatId,
      member.household_id,
      member.id,
      "account_balances",
      // as_of: confirmed as the balance at the last second of the
      // statement's day (or now, if that is still ahead), as
      // apply_bot_proposal stamps it.
      { items: [{ account_id: fund.id, name: fund.name, type: fund.type, currency: fund.currency, old_balance: old, new_balance: cash.amount, as_of: tradeDate }] },
      [
        "Set this balance from the statement?",
        `${fund.name} · ${old === null ? "no balance" : `${fund.currency} ${old.toLocaleString("en-US")}`} → ${fund.currency} ${cash.amount.toLocaleString("en-US")}`,
      ].join("\n"),
      ref ? `${ref}:cash` : null,
    );
  }
  return true;
}
