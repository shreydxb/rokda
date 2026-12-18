// The statement check's comparison (statementCheck.ts): each line of a broker
// statement against the member's holdings, and the trade that explains each
// difference. Pure functions, tested on their own; made-up stocks only.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { compareStatement, draftFor, proposable, type StatementHolding, type StatementLine, statementSummary } from "./statementCheck.ts";

const ME = "m-sender";
const PARTNER = "m-partner";

function holding(over: Partial<StatementHolding>): StatementHolding {
  return {
    id: "h-abc", name: "Example Co", currency: "INR", asset_class: "india_equity", price_symbol: "EXCO.NS", price_provider: "yahoo",
    owner_member_id: ME, funds_account_id: "f-1", trades_version: 1, quantity: 10, current_price: 120, avg_price: 100, ...over,
  };
}
const line = (over: Partial<StatementLine>): StatementLine => ({ symbol: "EXCO", name: "Example Co", units: 10, avgPrice: 100, currency: "INR", ...over });

Deno.test("a statement that matches changes nothing", () => {
  const c = compareStatement([line({ avgPrice: 100.3 })], [holding({})], ME);
  assertEquals(c.matches, 1);
  assertEquals(c.differences, []);
  assertEquals(c.unexplained, []);
  const text = statementSummary(c, { asOf: "13 Dec", shown: 10 });
  assert(text.includes("Everything matches"));
});

Deno.test("more units: a buy of the difference at the price that moves the average", () => {
  // 10 at 100, then 5 more makes 15 at 110: the 5 cost 130 each.
  const c = compareStatement([line({ units: 15, avgPrice: 110 })], [holding({})], ME);
  assertEquals(c.differences.length, 1);
  const d = c.differences[0];
  assertEquals(d.kind, "buy");
  if (d.kind !== "buy") return;
  assertEquals(d.units, 5);
  assertEquals(d.price, 130);
  const draft = draftFor(d, ME, "2026-12-13");
  assertEquals([draft.side, draft.units, draft.price, draft.holdingId, draft.tradeDate], ["buy", 5, 130, "h-abc", "2026-12-13"]);
});

Deno.test("fewer units: a sale, its price left to ask", () => {
  const c = compareStatement([line({ units: 4 })], [holding({})], ME);
  const d = c.differences[0];
  assertEquals(d.kind, "sell");
  if (d.kind !== "sell") return;
  assertEquals(d.units, 6);
  const draft = draftFor(d, ME, "2026-12-13");
  assertEquals([draft.side, draft.units, draft.price], ["sell", 6, null]);
});

Deno.test("a sale that moved the average doesn't add up, and is not proposed", () => {
  const c = compareStatement([line({ units: 4, avgPrice: 90 })], [holding({})], ME);
  assertEquals(c.differences, []);
  assertEquals(c.unexplained, [{ label: "Example Co", reason: "average" }]);
});

Deno.test("units times n with the average divided by n: a split", () => {
  const c = compareStatement([line({ units: 50, avgPrice: 20.04 })], [holding({})], ME);
  const d = c.differences[0];
  assertEquals(d.kind, "split");
  if (d.kind !== "split") return;
  assertEquals(d.ratio, 5);
  assertEquals(draftFor(d, ME, "2026-12-13").ratio, 5);
});

Deno.test("a stock only on the statement is a new holding; one only in the app is listed, never changed", () => {
  const c = compareStatement(
    [line({}), line({ symbol: "NEWS", name: "Newstock", units: 3, avgPrice: 250, currency: "inr" })],
    [holding({}), holding({ id: "h-old", name: "Other Inc", price_symbol: "OTHR.NS" }), holding({ id: "h-closed", name: "Gone Ltd", price_symbol: "GONE.NS", quantity: 0 })],
    ME,
  );
  assertEquals(c.matches, 1);
  const d = c.differences[0];
  assertEquals(d.kind, "new");
  if (d.kind !== "new") return;
  assertEquals([d.units, d.price], [3, 250]);
  const draft = draftFor(d, ME, "2026-12-13");
  assertEquals([draft.holdingId, draft.priceCurrency, draft.stock], [null, "INR", "NEWS"]);
  // A closed holding is not missing from the statement.
  assertEquals(c.notOnStatement.map((h) => h.id), ["h-old"]);
  assert(statementSummary(c, { asOf: "13 Dec", shown: 10 }).includes("not on the statement (left as they are): Other Inc"));
});

Deno.test("a stock bought back after selling out goes into its old holding", () => {
  const c = compareStatement([line({ units: 4, avgPrice: 150 })], [holding({ quantity: 0, avg_price: 100 })], ME);
  const d = c.differences[0];
  assertEquals(d.kind, "buy");
  if (d.kind !== "buy") return;
  assertEquals([d.units, d.price, d.holding.id], [4, 150, "h-abc"]);
});

Deno.test("only the member's own holdings are matched", () => {
  const c = compareStatement([line({})], [holding({ owner_member_id: PARTNER })], ME);
  assertEquals(c.differences[0].kind, "new");
  assertEquals(c.notOnStatement, []);
});

Deno.test("a stock listed twice is one holding, its average weighted", () => {
  const c = compareStatement([line({ units: 6, avgPrice: 90 }), line({ units: 4, avgPrice: 115 })], [holding({})], ME);
  assertEquals(c.matches, 1);
});

Deno.test("what can't be explained is listed, not guessed", () => {
  const c = compareStatement(
    [
      line({ symbol: "HALF", name: "Half Read", units: null }),
      line({ currency: "USD" }),
      line({ symbol: "SAME", name: "Same Units", units: 10, avgPrice: 140 }),
      line({ symbol: "TWIN", name: "Twin" }),
    ],
    [
      holding({}),
      holding({ id: "h-same", name: "Same Units", price_symbol: "SAME.NS", avg_price: 100 }),
      holding({ id: "h-t1", name: "Twin", price_symbol: "TWIN.NS" }),
      holding({ id: "h-t2", name: "Twin", price_symbol: "TWIN.BO" }),
    ],
    ME,
  );
  assertEquals(c.differences, []);
  assertEquals(c.unexplained.map((u) => u.reason), ["unreadable", "currency", "average_only", "two_holdings"]);
  assertEquals(c.notOnStatement, []);
});

Deno.test("the summary proposes up to the shown number and lists the rest, with the cash", () => {
  const lines = Array.from({ length: 3 }, (_, i) => line({ symbol: `NEW${i}`, name: `New ${i}` }));
  const c = compareStatement(lines, [], ME);
  const text = statementSummary(c, { asOf: "13 Dec", shown: 2, cash: { amount: 5000, currency: "INR" } });
  assert(text.includes("Checked 3 holdings against the statement of 13 Dec."));
  assert(text.includes("2 differ, each below to confirm or skip:"));
  assert(text.includes("1 more differs; fix in the app:"));
  assert(text.includes("· New 2: not in the app, 10 units"));
  assert(text.includes("Cash on the statement:"));
});

Deno.test("a sale is not proposed: the summary gives the message to send with its price", () => {
  const c = compareStatement([line({ units: 4 })], [holding({})], ME);
  assertEquals(proposable(c), []);
  const text = statementSummary(c, { asOf: "13 Dec", shown: 10 });
  assert(text.includes("1 has fewer units, a sale the statement has no price for. Send each with its price:"));
  assert(text.includes("· sold 6 Example Co at PRICE on 13 Dec"));
});

Deno.test("a new stock without a currency is listed, not asked about", () => {
  const c = compareStatement([line({ symbol: "NEWS", name: "Newstock", currency: null })], [], ME);
  assertEquals(c.differences, []);
  assertEquals(c.unexplained, [{ label: "Newstock", reason: "no_currency" }]);
});

Deno.test("screenshots are partial: what they don't show is not listed as missing", () => {
  const c = compareStatement([line({})], [holding({}), holding({ id: "h-old", name: "Other Inc", price_symbol: "OTHR.NS" })], ME);
  const text = statementSummary(c, { asOf: "13 Dec", shown: 10, partial: true });
  assert(!text.includes("Other Inc"));
  assert(text.includes("Only what the screenshots show was checked"));
});

Deno.test("a holding traded on or after the statement's day is not compared, nor listed as missing", () => {
  // Accurate on the statement's day (15), then 5 sold: the app's 10 is right.
  const c = compareStatement(
    [line({ units: 15 })],
    [holding({}), holding({ id: "h-new", name: "Bought Since", price_symbol: "BGHT.NS" })],
    ME,
    new Set(["h-abc", "h-new"]),
  );
  assertEquals(c.differences, []);
  assertEquals(c.unexplained, [{ label: "Example Co", reason: "traded_since" }]);
  assertEquals(c.notOnStatement, []);
  assertEquals(c.matched.map((h) => h.id), ["h-abc"]);
  const text = statementSummary(c, { asOf: "13 Dec", shown: 10 });
  assert(text.includes("· Example Co: traded on or after the statement's day"), text);
});

Deno.test("a stock listed in two currencies is sent to the app, whichever row comes first", () => {
  const inr = line({});
  const usd = line({ units: 5, avgPrice: 2, currency: "USD" });
  const unknown = line({ units: 5, currency: null });
  for (const rows of [[inr, usd], [usd, inr], [inr, unknown], [unknown, inr]]) {
    const c = compareStatement(rows, [holding({})], ME);
    assertEquals(c.differences, [], JSON.stringify(rows));
    assertEquals(c.unexplained, [{ label: "Example Co", reason: "currencies" }]);
    assertEquals(c.matched.map((h) => h.id), ["h-abc"]);
    // One not yet in the app is not proposed either.
    const fresh = compareStatement(rows, [], ME);
    assertEquals([fresh.differences, fresh.unexplained.map((u) => u.reason)], [[], ["currencies"]]);
  }
  const text = statementSummary(compareStatement([inr, usd], [holding({})], ME), { asOf: "13 Dec", shown: 10 });
  assert(text.includes("· Example Co: listed in more than one currency"), text);
});

Deno.test("rows in the same currency, however written, still combine", () => {
  const c = compareStatement([line({ units: 6, avgPrice: 90, currency: "inr" }), line({ units: 4, avgPrice: 115 })], [holding({})], ME);
  assertEquals(c.matches, 1);
});

Deno.test("cash held back is shown with the reason, not offered", () => {
  const c = compareStatement([line({})], [holding({})], ME);
  const cash = { amount: 5000, currency: "INR" };
  const moved = statementSummary(c, { asOf: "13 Dec", shown: 10, cash, cashHeld: "moved" });
  assert(moved.includes("Cash on the statement: "), moved);
  assert(moved.includes("not offered: the fund has moved since the statement's day. Confirm its balance in the app."), moved);
  assert(!moved.includes("below to confirm"), moved);
  const trades = statementSummary(compareStatement([line({ units: 4 })], [holding({})], ME), { asOf: "13 Dec", shown: 10, cash, cashHeld: "pending" });
  assert(trades.includes("not offered while lines above are left to record or fix. Do those, then confirm the balance in the app."), trades);
});
