// A broker's holdings statement checked against the app (SHR-372; share
// trades step 5; docs/superpowers/plans/2026-12-13-share-trades-statement-check.md).
// The statement has been read into lines elsewhere (a spreadsheet, or
// screenshots read by the AI service); here each line is matched to one of
// the member's holdings and compared, and every difference gets the trade
// that would explain it, as a draft the ordinary trade path previews and
// confirms. Nothing here reads the database or the network, and no
// difference is ever applied here: the member confirms each one.
import { money } from "../_shared/applib/botFormat.js";
import { type HoldingLite, normaliseSymbol, type TradeDraft } from "./trades.ts";

export type StatementLine = {
  // What the statement calls the stock: its ticker where it shows one, its
  // name otherwise. Either may be missing, not both.
  symbol: string | null;
  name: string | null;
  units: number | null;
  avgPrice: number | null;
  currency: string | null;
};

export type StatementHolding = HoldingLite & { avg_price: number | null };

export type Difference =
  | { kind: "buy"; holding: StatementHolding; line: StatementLine; units: number; price: number }
  | { kind: "sell"; holding: StatementHolding; line: StatementLine; units: number }
  | { kind: "split"; holding: StatementHolding; line: StatementLine; ratio: number }
  | { kind: "new"; line: StatementLine; units: number; price: number };

// Why a line or a holding could not be turned into a trade: listed for the
// member to fix in the app, never guessed.
export type Unexplained = {
  label: string;
  reason: "unreadable" | "currency" | "currencies" | "no_currency" | "average" | "average_only" | "two_holdings" | "traded_since";
};

export type StatementComparison = {
  matches: number;
  differences: Difference[];
  unexplained: Unexplained[];
  // Holdings the member has (units above zero) that the statement does not
  // list. Never sold or deleted: a statement can leave a line out.
  notOnStatement: StatementHolding[];
  // The holdings the statement's lines matched, so the caller can tell which
  // broker the statement is from.
  matched: StatementHolding[];
};

// Units compare to six places, as the database keeps them.
const UNIT_PLACES = 1e6;
// Brokers round the average, and some put brokerage in it and some don't
// (accounts.brokerage_in_average), so averages within half a percent agree.
const AVERAGE_TOLERANCE = 0.005;

const roundUnits = (n: number) => Math.round(n * UNIT_PLACES) / UNIT_PLACES;
const roundPrice = (n: number) => Math.round(n * 1e4) / 1e4;
const positive = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;
const near = (a: number, b: number) => Math.abs(a - b) <= AVERAGE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b));

function labelOf(line: StatementLine): string {
  return (line.name?.trim() || line.symbol?.trim() || "A line").replace(/\s+/g, " ");
}

function keyOf(line: StatementLine): string {
  return normaliseSymbol(line.symbol ?? "") || `name:${(line.name ?? "").trim().toLowerCase()}`;
}

// A statement can list one stock twice (two exchanges, two lots). They are
// one holding: units added, the average weighted by units. Rows in different
// currencies (or one without) are not added up: the stock is marked mixed,
// whichever row came first (SHR-419).
function combine(lines: StatementLine[]): Array<StatementLine & { mixed?: true }> {
  const byKey = new Map<string, StatementLine & { mixed?: true }>();
  for (const line of lines) {
    const key = keyOf(line);
    const seen = byKey.get(key);
    if (!seen) {
      byKey.set(key, { ...line });
      continue;
    }
    if (seen.mixed) continue;
    if ((seen.currency ?? "").toUpperCase() !== (line.currency ?? "").toUpperCase()) {
      byKey.set(key, { ...seen, mixed: true });
      continue;
    }
    if (!positive(seen.units) || !positive(line.units) || !positive(seen.avgPrice) || !positive(line.avgPrice)) {
      // Half-read twins can't be weighted; the combined line is unreadable.
      byKey.set(key, { ...seen, units: null });
      continue;
    }
    const units = seen.units + line.units;
    byKey.set(key, { ...seen, units, avgPrice: (seen.units * seen.avgPrice + line.units * line.avgPrice) / units });
  }
  return [...byKey.values()];
}

// The member's holdings a line names: by feed symbol, else by name. Shared
// holdings and another member's are never matched, as for a typed trade.
function holdingsFor(line: StatementLine, holdings: StatementHolding[]): StatementHolding[] {
  const symbol = normaliseSymbol(line.symbol ?? "");
  const name = (line.name ?? "").trim().toLowerCase();
  const bySymbol = symbol ? holdings.filter((h) => h.price_symbol !== null && normaliseSymbol(h.price_symbol) === symbol) : [];
  if (bySymbol.length > 0) return bySymbol;
  return holdings.filter((h) =>
    (name && h.name.trim().toLowerCase() === name) || (symbol && normaliseSymbol(h.name) === symbol)
  );
}

// The whole number n when `after` is n times `before` (a split n for 1).
function splitRatio(before: number, after: number): number | null {
  const n = after / before;
  const whole = Math.round(n);
  return whole >= 2 && Math.abs(after - whole * before) < 1e-5 ? whole : null;
}

/**
 * Compare a statement's lines with one member's holdings at the broker.
 * `holdings` should already be the member's own at that broker (the caller
 * knows which fund the statement is for); closed holdings may be included, so
 * a stock bought back goes into its old holding. `tradedSince` holds the
 * holdings with a trade dated on or after the statement's day: today's units
 * are not what the statement saw, so those are listed, never compared.
 */
export function compareStatement(
  lines: StatementLine[],
  holdings: StatementHolding[],
  ownerMemberId: string,
  tradedSince: Set<string> = new Set(),
): StatementComparison {
  const own = holdings.filter((h) => h.owner_member_id === ownerMemberId);
  const result: StatementComparison = { matches: 0, differences: [], unexplained: [], notOnStatement: [], matched: [] };
  const seen = new Set<string>();

  for (const line of combine(lines)) {
    const label = labelOf(line);
    if (line.mixed) {
      for (const h of holdingsFor(line, own)) seen.add(h.id);
      result.unexplained.push({ label, reason: "currencies" });
      continue;
    }
    if (!positive(line.units) || !positive(line.avgPrice) || (!line.symbol && !line.name)) {
      result.unexplained.push({ label, reason: "unreadable" });
      continue;
    }
    const units = roundUnits(line.units);
    const found = holdingsFor(line, own);
    if (found.length > 1) {
      for (const h of found) seen.add(h.id);
      result.unexplained.push({ label, reason: "two_holdings" });
      continue;
    }
    const holding = found[0];
    if (!holding) {
      // A first buy needs the stock's currency, and asking for it would hold
      // up every other proposal behind one question.
      if (!line.currency) result.unexplained.push({ label, reason: "no_currency" });
      else result.differences.push({ kind: "new", line, units, price: roundPrice(line.avgPrice) });
      continue;
    }
    seen.add(holding.id);
    if (tradedSince.has(holding.id)) {
      result.unexplained.push({ label, reason: "traded_since" });
      continue;
    }
    if (line.currency && line.currency.toUpperCase() !== holding.currency.toUpperCase()) {
      result.unexplained.push({ label, reason: "currency" });
      continue;
    }
    const held = roundUnits(Math.max(0, Number(holding.quantity) || 0));
    const avg = Number(holding.avg_price) || 0;
    if (held === units) {
      if (held > 0 && avg > 0 && !near(avg, line.avgPrice)) result.unexplained.push({ label, reason: "average_only" });
      else result.matches += 1;
      continue;
    }
    if (held > 0 && avg > 0) {
      const ratio = splitRatio(held, units);
      if (ratio !== null && near(avg / ratio, line.avgPrice)) {
        result.differences.push({ kind: "split", holding, line, ratio });
        continue;
      }
    }
    if (units > held) {
      // The price that moves the average from the app's to the statement's.
      // A closed holding has no average to move: the buy is at the
      // statement's average.
      const bought = roundUnits(units - held);
      const price = held > 0 ? (line.avgPrice * units - avg * held) / bought : line.avgPrice;
      if (!(price > 0) || !Number.isFinite(price)) {
        result.unexplained.push({ label, reason: "average" });
        continue;
      }
      result.differences.push({ kind: "buy", holding, line, units: bought, price: roundPrice(price) });
      continue;
    }
    // Fewer units: a sale. A sale leaves the average as it was, so one that
    // moved it doesn't add up.
    if (avg > 0 && !near(avg, line.avgPrice)) {
      result.unexplained.push({ label, reason: "average" });
      continue;
    }
    result.differences.push({ kind: "sell", holding, line, units: roundUnits(held - units) });
  }

  // One traded since may have been bought after the statement's day.
  result.notOnStatement = own.filter((h) => !seen.has(h.id) && !tradedSince.has(h.id) && (Number(h.quantity) || 0) > 0);
  result.matched = own.filter((h) => seen.has(h.id));
  return result;
}

// A sale's price is not on a holdings statement, and the bot asks one
// question at a time, so a sale is not proposed: the summary gives the
// message that records it, for the member to send with the price.
export function proposable(c: StatementComparison): Exclude<Difference, { kind: "sell" }>[] {
  return c.differences.filter((d): d is Exclude<Difference, { kind: "sell" }> => d.kind !== "sell");
}

/**
 * The draft the trade path previews and confirms for one difference, dated
 * the statement's day. A sale has no price on a holdings statement, so its
 * draft asks for one (TradeDraft.price null). A new holding is left for the
 * trade path to set up (newHoldingFor), with the statement's currency.
 */
export function draftFor(diff: Difference, ownerMemberId: string, tradeDate: string): TradeDraft {
  const base = {
    stock: diff.line.symbol ?? diff.line.name ?? "",
    tradeDate,
    tradedAt: null,
    fees: 0,
    tax: null,
    ownerMemberId,
    candidates: [],
    newHolding: null,
    awaiting: null,
    lastUpdateId: null,
  };
  if (diff.kind === "split") {
    return { ...base, side: "split", units: null, price: null, priceCurrency: null, ratio: diff.ratio, holdingId: diff.holding.id };
  }
  if (diff.kind === "sell") {
    return { ...base, side: "sell", units: diff.units, price: null, priceCurrency: diff.holding.currency, ratio: null, holdingId: diff.holding.id };
  }
  if (diff.kind === "buy") {
    return { ...base, side: "buy", units: diff.units, price: diff.price, priceCurrency: diff.holding.currency, ratio: null, holdingId: diff.holding.id };
  }
  return { ...base, side: "buy", units: diff.units, price: diff.price, priceCurrency: diff.line.currency?.toUpperCase() ?? null, ratio: null, holdingId: null };
}

const UNEXPLAINED_WORDS: Record<Unexplained["reason"], string> = {
  unreadable: "couldn't read its units or average",
  currency: "a different currency from the app",
  currencies: "listed in more than one currency",
  no_currency: "not in the app, and the statement doesn't say its currency",
  average: "the average doesn't add up to a trade",
  average_only: "same units, a different average",
  two_holdings: "matches two of your holdings",
  traded_since: "traded on or after the statement's day",
};

const CASH_WORDS = {
  offered: "below to confirm.",
  pending: "not offered while lines above are left to record or fix. Do those, then confirm the balance in the app.",
  moved: "not offered: the fund has moved since the statement's day. Confirm its balance in the app.",
};

function differenceLine(d: Difference): string {
  const name = d.kind === "new" ? labelOf(d.line) : d.holding.name;
  if (d.kind === "split") return `${name}: split ${d.ratio} for 1`;
  if (d.kind === "new") return `${name}: not in the app, ${units(d.units)} units`;
  return `${name}: ${units(d.units)} ${d.kind === "buy" ? "more" : "fewer"} units on the statement`;
}

function units(n: number): string {
  return Number.isInteger(n) ? String(n) : String(roundUnits(n));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The bot's reply before the proposals: what matched, what differs (each to
 * be confirmed or skipped below), what it could not explain, and what is in
 * the app but not on the statement. `shown` is how many differences get a
 * proposal; any more are listed to fix in the app. `cashHeld` says why the
 * cash is shown and not offered: the statement leaves lines to record or
 * fix, or the fund has moved since the statement's day.
 */
export function statementSummary(
  c: StatementComparison,
  opts: {
    asOf: string;
    shown: number;
    cash?: { amount: number; currency: string } | null;
    cashHeld?: "pending" | "moved" | null;
    partial?: boolean;
  },
): string {
  const cashLine = opts.cash ? `Cash on the statement: ${money(opts.cash.amount, opts.cash.currency)}, ${CASH_WORDS[opts.cashHeld ?? "offered"]}` : null;
  const checked = c.matches + c.differences.length + c.unexplained.length;
  const lines = [`Checked ${plural(checked, "holding", "holdings")} against the statement of ${opts.asOf}.`];
  if (c.differences.length === 0 && c.unexplained.length === 0 && c.notOnStatement.length === 0) {
    lines.push("Everything matches. Nothing to change.");
    if (cashLine) lines.push(cashLine);
    return lines.join("\n");
  }
  if (c.matches > 0) lines.push(`${c.matches} match.`);
  const all = proposable(c);
  const proposed = all.slice(0, opts.shown);
  const left = all.slice(opts.shown);
  if (proposed.length > 0) {
    lines.push(`${plural(proposed.length, "differs", "differ")}, each below to confirm or skip:`);
    for (const d of proposed) lines.push(`· ${differenceLine(d)}`);
  }
  if (left.length > 0) {
    lines.push(`${plural(left.length, "more differs", "more differ")}; fix in the app:`);
    for (const d of left) lines.push(`· ${differenceLine(d)}`);
  }
  const sales = c.differences.filter((d) => d.kind === "sell");
  if (sales.length > 0) {
    lines.push(`${plural(sales.length, "has", "have")} fewer units, a sale the statement has no price for. Send each with its price:`);
    for (const d of sales) if (d.kind === "sell") lines.push(`· sold ${units(d.units)} ${d.holding.name} at PRICE on ${opts.asOf}`);
  }
  if (c.unexplained.length > 0) {
    lines.push(`${plural(c.unexplained.length, "needs", "need")} a look in the app:`);
    for (const u of c.unexplained) lines.push(`· ${u.label}: ${UNEXPLAINED_WORDS[u.reason]}`);
  }
  if (opts.partial) {
    lines.push("Only what the screenshots show was checked; anything not on them is left as it is.");
  } else if (c.notOnStatement.length > 0) {
    lines.push(`In the app but not on the statement (left as they are): ${c.notOnStatement.map((h) => h.name).join(", ")}.`);
  }
  if (cashLine) lines.push(cashLine);
  return lines.join("\n");
}
