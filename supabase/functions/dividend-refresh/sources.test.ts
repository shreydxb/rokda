// What the dividend feed reads from Yahoo, NSE and Alpha Vantage, and which
// checks it plans for a night. The Alpha Vantage dividends and splits answers and
// its refusal are its public demo answers, renamed; every other fixture is
// synthetic, in each source's exact shape.

import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  type FollowedSymbol,
  nseRequestBody,
  nseSymbol,
  parseAlphaVantageDividends,
  parseAlphaVantageSplits,
  parseNseActions,
  parseYahooChart,
  planAlphaVantageCalls,
  planYahooSymbols,
} from "./sources.ts";

const fixture = (name: string) => JSON.parse(Deno.readTextFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

Deno.test("Yahoo: a combined ordinary and special dividend is one amount, on its Indian ex-date", () => {
  const { dividends } = parseYahooChart(fixture("yahoo-combined-special.json"));
  assert(dividends.ok);
  const feb = dividends.items.find((d) => d.ex_date === "2025-02-14");
  assertEquals(feb, { ex_date: "2025-02-14", amount: 60, currency: "INR", pay_date: null, record_date: null, declared_on: null });
  assertEquals(dividends.covered_from, "2005-04-01");
});

Deno.test("Yahoo: a bonus issue arrives as a split with its ratio", () => {
  const { splits } = parseYahooChart(fixture("yahoo-bonus.json"));
  assert(splits.ok);
  assertEquals(splits.items.find((s) => s.effective_date === "2023-03-10"), { effective_date: "2023-03-10", ratio: 2 });
});

Deno.test("Yahoo: an unknown symbol is a failure, not an empty list", () => {
  const { dividends, splits } = parseYahooChart(fixture("yahoo-not-found.json"));
  assertEquals(dividends.ok, false);
  assertEquals(splits.ok, false);
  assertEquals(parseYahooChart({}).dividends.ok, false);
});

Deno.test("Alpha Vantage: dividends with every date, and None read as no date", () => {
  const result = parseAlphaVantageDividends(fixture("av-dividends.json"));
  assert(result.ok);
  assertEquals(result.items[0], {
    ex_date: "2026-11-10", amount: 1.69, currency: null, pay_date: "2026-12-10", record_date: "2026-11-10", declared_on: "2026-10-21",
  });
  const oldest = result.items[result.items.length - 1];
  assertEquals(oldest.pay_date, null);
  assertEquals(oldest.declared_on, null);
  assertEquals(result.covered_from, oldest.ex_date);
});

Deno.test("Alpha Vantage: amounts as paid, and a zero entry skipped", () => {
  const result = parseAlphaVantageDividends(fixture("av-dividends-split.json"));
  assert(result.ok);
  assertEquals(result.items.find((d) => d.ex_date === "2025-05-16")?.amount, 0.2);
  assertEquals(result.items.some((d) => d.ex_date === "2025-05-30"), false);
});

Deno.test("Alpha Vantage: a note or limit message at HTTP 200 is a failure", () => {
  assertEquals(parseAlphaVantageDividends(fixture("av-information.json")).ok, false);
  assertEquals(parseAlphaVantageDividends({}).ok, false);
  assertEquals(parseAlphaVantageDividends({ symbol: "ABC" }).ok, false);
  assertEquals(parseAlphaVantageSplits(fixture("av-information.json")).ok, false);
});

Deno.test("Alpha Vantage: splits with their factors", () => {
  const result = parseAlphaVantageSplits(fixture("av-splits.json"));
  assert(result.ok);
  assertEquals(result.items[0], { effective_date: "2021-11-04", ratio: 1.046 });
});

const NOW = new Date("2026-11-02T01:30:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const sym = (symbol: string, over: Partial<FollowedSymbol> = {}): FollowedSymbol => ({
  symbol, provider: "alphavantage", held: true,
  dividends_last_success_at: daysAgo(1), splits_last_success_at: daysAgo(1),
  ex_passed_since_success: false, needs_splits: false, ...over,
});

Deno.test("Yahoo plan: held shares every night, sold ones weekly", () => {
  const plan = planYahooSymbols([
    sym("A.NS", { provider: "yahoo" }),
    sym("B.NS", { provider: "yahoo", held: false, dividends_last_success_at: daysAgo(2) }),
    sym("C.NS", { provider: "yahoo", held: false, dividends_last_success_at: daysAgo(8) }),
    sym("D.NS", { provider: "yahoo", held: false, dividends_last_success_at: null }),
    sym("E"),
  ], NOW);
  assertEquals(plan, ["A.NS", "C.NS", "D.NS"]);
});

Deno.test("Alpha Vantage plan: nothing due, no calls", () => {
  assertEquals(planAlphaVantageCalls([sym("A"), sym("B", { dividends_last_success_at: daysAgo(2) })], NOW), []);
});

Deno.test("Alpha Vantage plan: an ex-date just passed first, then never checked, never more than five", () => {
  const plan = planAlphaVantageCalls([
    sym("OLD1", { dividends_last_success_at: daysAgo(9) }),
    sym("OLD2", { dividends_last_success_at: daysAgo(5) }),
    sym("NEW", { dividends_last_success_at: null, splits_last_success_at: daysAgo(1) }),
    sym("EXPASSED", { ex_passed_since_success: true }),
    sym("OLD3", { dividends_last_success_at: daysAgo(4) }),
    sym("OLD4", { dividends_last_success_at: daysAgo(7) }),
    sym("OLD5", { dividends_last_success_at: daysAgo(6) }),
  ], NOW);
  assertEquals(plan.length, 5);
  assertEquals(plan.slice(0, 2), [{ fn: "DIVIDENDS", symbol: "EXPASSED" }, { fn: "DIVIDENDS", symbol: "NEW" }]);
  assertEquals(plan.slice(2).map((c) => c.symbol), ["OLD1", "OLD4", "OLD5"]);
});

Deno.test("Alpha Vantage plan: a split check keeps a place, and a changed past amount goes first", () => {
  const plan = planAlphaVantageCalls([
    sym("A", { dividends_last_success_at: daysAgo(9) }),
    sym("B", { dividends_last_success_at: daysAgo(8) }),
    sym("C", { dividends_last_success_at: daysAgo(7) }),
    sym("D", { dividends_last_success_at: daysAgo(6) }),
    sym("E", { dividends_last_success_at: daysAgo(5) }),
    sym("F", { splits_last_success_at: null }),
    sym("G", { needs_splits: true }),
  ], NOW);
  assertEquals(plan.length, 5);
  assertEquals(plan.filter((c) => c.fn === "DIVIDENDS").length, 4);
  assertEquals(plan[4], { fn: "SPLITS", symbol: "G" });
});

Deno.test("Alpha Vantage plan: a sold share is checked weekly", () => {
  assertEquals(planAlphaVantageCalls([sym("S", { held: false, dividends_last_success_at: daysAgo(5) })], NOW), []);
  assertEquals(planAlphaVantageCalls([sym("S", { held: false, dividends_last_success_at: daysAgo(8) })], NOW), [{ fn: "DIVIDENDS", symbol: "S" }]);
});

// An answer with an item that cannot be read is a failure, never a shorter
// list: a shorter list would read as dividends the source dropped.
Deno.test("Yahoo: an unreadable dividend or split fails the answer; a zero amount is skipped", () => {
  const chart = (dividends: unknown, splits: unknown = {}) => ({
    chart: { result: [{ meta: { currency: "INR", exchangeTimezoneName: "Asia/Kolkata", firstTradeDate: 1_000_000_000 }, events: { dividends, splits } }] },
  });
  assertEquals(parseYahooChart(chart({ a: { amount: "abc", date: 1_700_000_000 } })).dividends.ok, false);
  assertEquals(parseYahooChart(chart({ a: { amount: 1, date: "soon" } })).dividends.ok, false);
  assertEquals(parseYahooChart(chart({}, { a: { numerator: 2, denominator: 0, date: 1_700_000_000 } })).splits.ok, false);
  const zero = parseYahooChart(chart({ a: { amount: 0, date: 1_700_000_000 }, b: { amount: 1, date: 1_710_000_000 } })).dividends;
  assert(zero.ok);
  assertEquals(zero.items.length, 1);
});

Deno.test("Yahoo: a share with no events reads as no dividends (the database refuses that for a share it had)", () => {
  const result = parseYahooChart({ chart: { result: [{ meta: { currency: "INR", exchangeTimezoneName: "Asia/Kolkata", firstTradeDate: 1_000_000_000 } }] } });
  assert(result.dividends.ok);
  assertEquals(result.dividends.items, []);
});

Deno.test("Alpha Vantage: an unreadable entry fails the answer; a zero amount is skipped", () => {
  const entry = (over: Record<string, string>) => ({ ex_dividend_date: "2025-03-01", declaration_date: "None", record_date: "None", payment_date: "None", amount: "0.5", ...over });
  assertEquals(parseAlphaVantageDividends({ data: [entry({}), entry({ ex_dividend_date: "None" })] }).ok, false);
  assertEquals(parseAlphaVantageDividends({ data: [entry({ amount: "n/a" })] }).ok, false);
  assertEquals(parseAlphaVantageSplits({ data: [{ effective_date: "2025-06-01", split_factor: "x" }] }).ok, false);
  const zero = parseAlphaVantageDividends({ data: [entry({ amount: "0.0" }), entry({ ex_dividend_date: "2025-06-01" })] });
  assert(zero.ok);
  assertEquals(zero.items.length, 1);
});

// NSE's public server (SHR-478). It answers a tool call: the list is a JSON
// string inside the answer, and each entry says what it is in words.
const nseAnswer = (over: Record<string, unknown>) => ({
  jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ symbol: "ABC", count: 1, actions: [], ...over }) }], isError: false },
});
const nseEntry = (actionType: string, purpose: string, adjustmentFactor = 1, exDate = "2026-06-10") => ({ exDate, actionType, purpose, adjustmentFactor });
function readNse(...actions: unknown[]) {
  const result = parseNseActions(nseAnswer({ actions }), "ABC");
  assert(result.ok, JSON.stringify(result));
  return result;
}

Deno.test("NSE: the symbol is encoded inside the request, and only NSE's shares are asked about", () => {
  assertEquals(nseSymbol("ABC.NS"), "ABC");
  assertEquals(nseSymbol("A&B.NS"), "A%26B");
  assertEquals([nseSymbol("ABC.BO"), nseSymbol("ABC")], [null, null]);
  const { method, params } = JSON.parse(nseRequestBody("A%26B", "2026-12-24"));
  assertEquals(method, "tools/call");
  assertEquals(params, { name: "get_corporate_actions", arguments: { symbol: "A%26B", fromDate: "2000-01-01", toDate: "2027-12-31" } });
});

Deno.test("NSE: a dividend's amount is every amount in its wording", () => {
  const amounts: [string, number, number | null][] = [
    ["Interim Dividend - Rs 5.50 Per Share", 5.5, 0],
    ["Dividend - Re 1 Per Sh", 1, 0],
    ["Dividend - Rs  12 Per Share", 12, 0],
    ["Dividend - Rs12 Per Share", 12, 0],
    ["Dividend-Rs.7.5/- Per Sh.", 7.5, 0],
    ["Interim Dividend Rs 11 Per Share/ Special Dividend Rs 46 Per Share", 57, 46],
    ["Interim Dividend - Rs 10 Per Share Special Dividend - Rs 66 Per Share", 76, 66],
    ["Annual General Meeting/Dividend - Rs 21.10 Per Share", 21.1, 0],
    ["Special Dividend - Rs 10 Per Share", 10, 10],
    ["Special Interim Dividend - Rs 4 Per Share", 4, 4],
    ["Final Dividend Re.1/- Per Share And Jubilee Special Dividend Re.0.50 Per Share", 1.5, 0.5],
    // Not where it says whose it is: not known, never 0 (SHR-484).
    ["Interim Dividend - Rs 5 Per Share (Special)", 5, null],
    ["Special & Final Dividend - Rs 5 Per Share Special", 5, null],
    ["Interim Dividend - Rs 5 Per Share (Special) / Final Dividend - Rs 2 Per Share", 7, null],
    ["Dividend - Rs 5 Per Share Special/ Dividend - Rs 2 Per Share", 7, null],
    ["Special And Final Dividend - Rs 10 Per Share", 10, null],
    ["Final & Special Dividend - Rs 12 Per Share", 12, null],
    ["Interim/Special Dividend - Rs 12 Per Share", 12, null],
    ["Spl Dividend - Rs 5 Per Share", 5, null],
    ["Spl. Dividend - Rs 5 Per Share", 5, null],
  ];
  for (const [purpose, amount, special] of amounts) {
    const { dividends, unread } = readNse(nseEntry("DIVIDEND", purpose));
    assertEquals([dividends, unread], [[{ ex_date: "2026-06-10", amount, special }], 0], purpose);
  }
});

Deno.test("NSE: a dividend whose amount can't be read in full is left out, never read short", () => {
  const partly = [
    "Interim Dividend", "Dividend - Rs 5 Per Share/Special Dividend", "Dividend - Rs 1,000 Per Share", "Dividend - Rs 1.50, Per Share",
    "Interim Dividend - Rs 1.50, Special Dividend - Rs 2 Per Share", "Interim Dividend - Rs 5 Per Share / Special - Rs 10 Per Share",
  ];
  for (const purpose of partly) {
    const { dividends, unread } = readNse(nseEntry("DIVIDEND", purpose), nseEntry("DIVIDEND", "Dividend - Rs 2 Per Share", 1, "2025-06-10"));
    assertEquals([dividends, unread], [[{ ex_date: "2025-06-10", amount: 2, special: 0 }], 1], purpose);
  }
});

Deno.test("NSE: a ratio comes from the wording and must agree with the factor", () => {
  const face = (from: string, to: string) => `Face Value Split (Sub-Division) - From ${from}/- Per Share To ${to}/- Per Share`;
  const ratios: [string, string, number, number][] = [
    ["BONUS", "Bonus 1:2", 0.6667, 1.5],
    ["BONUS", "Bonus 4:1", 0.2, 5],
    ["BONUS", "Bonus 1:3", 0.75, 4 / 3],
    ["SPLIT", face("Rs 10", "Rs 2"), 0.2, 5],
    ["SPLIT", face("Rs2", "Re 1"), 0.5, 2],
  ];
  for (const [type, purpose, factor, ratio] of ratios) {
    const { splits, unread } = readNse(nseEntry(type, purpose, factor));
    assertEquals([splits, unread], [[{ effective_date: "2026-06-10", ratio }], 0], purpose);
  }
  // A bonus paid in debentures changes no share count, and wording that
  // disagrees with NSE's own factor can't be trusted.
  for (const [purpose, factor] of [["Bonus Debentures 1:1", 0.5], ["Bonus 1:1", 0.2]] as const) {
    const { splits, unread } = readNse(nseEntry("BONUS", purpose, factor));
    assertEquals([splits, unread], [[], 1], purpose);
  }
});

Deno.test("NSE: a split and a bonus on one day both come through", () => {
  const { splits } = readNse(nseEntry("BONUS", "Bonus 4:1", 0.2), nseEntry("SPLIT", "Face Value Split (Sub-Division) - From Rs 2/- Per Share To Re 1/- Per Share", 0.5));
  assertEquals(splits.map((s) => s.ratio), [5, 2]);
});

// One of a day's entries is not the day's: it would replace a ratio or an
// amount that has both.
Deno.test("NSE: an entry that can't be read leaves out the others of its kind that day", () => {
  const split = nseEntry("SPLIT", "Face Value Split (Sub-Division) - From Rs 5/- Per Share To Re 1/- Per Share", 0.2);
  const dividend = nseEntry("DIVIDEND", "Special Dividend - Rs 46 Per Share");
  const other = nseEntry("DIVIDEND", "Dividend - Rs 2 Per Share", 1, "2025-06-10");
  assertEquals(readNse(split, nseEntry("BONUS", "Bonus 1:1", undefined), dividend, other), {
    ok: true, dividends: [{ ex_date: "2026-06-10", amount: 46, special: 46 }, { ex_date: "2025-06-10", amount: 2, special: 0 }], splits: [], unread: 2,
  });
  assertEquals(readNse(split, nseEntry("DIVIDEND", "Interim Dividend"), dividend, other), {
    ok: true, dividends: [{ ex_date: "2025-06-10", amount: 2, special: 0 }], splits: [{ effective_date: "2026-06-10", ratio: 5 }], unread: 2,
  });
  // With no day of its own it says nothing of any other's.
  assertEquals(readNse(dividend, nseEntry("DIVIDEND", "Interim Dividend", 1, "")).dividends.length, 1);
});

Deno.test("NSE: other actions are ignored, and an entry with no readable date is left out", () => {
  const others = ["Buy Back", "Rights 3:25 @ Premium Rs 10/-", "Annual General Meeting"].map((p) => nseEntry("OTHER", p));
  assertEquals(readNse(...others), { ok: true, dividends: [], splits: [], unread: 0 });
  assertEquals(readNse(nseEntry("DIVIDEND", "Dividend - Rs 2 Per Share", 1, "-")), { ok: true, dividends: [], splits: [], unread: 1 });
});

// An unknown symbol gets an empty list too, so whether to believe one is the
// database's to say, from what it knows of the share.
Deno.test("NSE: an empty list is an answer", () => {
  assertEquals(readNse(), { ok: true, dividends: [], splits: [], unread: 0 });
});

Deno.test("NSE: an answer that can't be trusted is a failure", () => {
  const text = (t: string) => ({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: t }] } });
  const answers: [string, unknown][] = [
    ["a refused call", { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Unknown tool" } }],
    ["plain text", text("Cannot construct instance")],
    ["an error inside", nseAnswer({ error: "lookup failed" })],
    ["a warning inside", nseAnswer({ warning: "the list is incomplete" })],
    ["another share", nseAnswer({ symbol: "XYZ" })],
    ["no list", nseAnswer({ actions: null })],
    ["nothing", {}],
    ["no body", null],
  ];
  for (const [what, body] of answers) assertEquals(parseNseActions(body, "ABC").ok, false, what);
  const refused = parseNseActions(answers[0][1], "ABC");
  assertEquals(refused, { ok: false, error: "Unknown tool" });
});
