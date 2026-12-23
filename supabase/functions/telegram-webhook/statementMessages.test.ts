// A broker statement sent to the bot (statementMessages.ts), driven through
// the real handler against the fake backend (testing/harness.ts): a
// spreadsheet or a captioned screenshot is compared with the holdings and
// answered with a summary and the trades that explain the differences, each
// recorded as from a statement; nothing is saved without a yes.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { ABC, backend, capturedIntake, documentUpdate, dubaiDaysAgo, freshTest, handler, HOUSEHOLD, photoUpdate, sendCount, textUpdate, tradeFixtures, USD_FUND } from "./testing/harness.ts";
import { TRADE_READ_FAILED } from "./tradeMessages.ts";

const csv = (text: string) => new Uint8Array(new TextEncoder().encode(text));
const sent = () => backend.telegramSent.map((m) => String((m.body as { text?: string }).text ?? ""));

function holdingsAt(avg: number): void {
  tradeFixtures();
  backend.tables.holdings[0].avg_price = avg;
}

freshTest("a holdings download with more units proposes the buy that explains it, as from the statement", async () => {
  // 15 at 100 in the app; 20 at 110 on the statement: 5 bought at 140.
  holdingsAt(100);
  backend.fileBody = csv("Instrument,Qty.,Avg. cost\nABC,20,110\n");
  await handler(documentUpdate(7701, "holdings.csv"));
  assertEquals(capturedIntake().length, 0);
  assert(sent()[0].startsWith("Checked 1 holding against the statement of"), sent()[0]);
  assert(sent()[0].includes("· ABC: 5 more units on the statement"), sent()[0]);
  const preview = backend.rpcCalls.find((c) => c.fn === "preview_trade");
  assertEquals([preview?.args.p_holding_id, preview?.args.p_kind, preview?.args.p_units, preview?.args.p_price], [ABC, "buy", 5, 140]);
  const proposals = backend.tables.bot_proposals.filter((r) => r.kind === "trade");
  assertEquals(proposals.length, 1);
  assertEquals((proposals[0].payload as Record<string, unknown>).source, "statement");
  assertEquals((proposals[0].payload as Record<string, unknown>).confirmations, { [USD_FUND]: null });
  assert(String(proposals[0].source_ref).endsWith(":s0"), String(proposals[0].source_ref));
});

// Asked again after a stale yes, and again when that preview failed to send
// and Telegram delivered the yes twice, it is still the statement's trade.
for (const lost of [false, true]) {
  freshTest(`a statement's trade asked again is still the statement's${lost ? ", when its preview had to be sent again" : ""}`, async () => {
    holdingsAt(100);
    backend.fileBody = csv("Instrument,Qty.,Avg. cost\nABC,20,110\n");
    await handler(documentUpdate(7711, "holdings.csv"));
    backend.tradeOutcome = { outcome: "stale", error: "fund_confirmed_since" };
    if (lost) {
      // The lead and the new preview are both refused.
      backend.faults.refuseFirstSends = sendCount + 2;
      assertEquals((await handler(textUpdate(7712, "yes"))).status, 500);
    }
    assertEquals((await handler(textUpdate(7712, "yes"))).status, 200);
    const trades = backend.tables.bot_proposals.filter((r) => r.kind === "trade");
    assertEquals(trades.map((r) => [r.status, (r.payload as Record<string, unknown>).source]), [["expired", "statement"], ["proposed", "statement"]]);
  });
}

freshTest("a download that matches says so and proposes nothing", async () => {
  holdingsAt(100);
  backend.fileBody = csv("Symbol,Quantity,Average Price\nABC,15,100.2\n");
  await handler(documentUpdate(7702, "holdings.csv"));
  assert(sent()[0].includes("Everything matches"), sent()[0]);
  assertEquals(backend.tables.bot_proposals.length, 0);
  assertEquals(capturedIntake().length, 0);
});

freshTest("a spreadsheet that isn't a holdings download goes the way any file does", async () => {
  holdingsAt(100);
  backend.fileBody = csv("Date,Narration,Amount\n01-12-2026,Shop,40\n");
  await handler(documentUpdate(7703, "bank.csv"));
  assertEquals(backend.tables.bot_proposals.length, 0);
  assertEquals(capturedIntake().length, 1);
});

freshTest("a screenshot captioned holdings is read, checked as partial, and its cash offered for the fund", async () => {
  holdingsAt(100);
  backend.screenshot = { holdings: [{ symbol: "ABC", name: "ABC Inc", units: 15, avg_price: 100, currency: "USD" }], cash: 750, cash_currency: "USD", as_of: null };
  await handler(photoUpdate(7704, "my holdings"));
  assertEquals(capturedIntake().length, 0);
  assert(sent()[0].includes("Everything matches"), sent()[0]);
  const cash = backend.tables.bot_proposals.find((r) => r.kind === "account_balances");
  assert(cash, "the cash was not offered");
  const item = ((cash.payload as Record<string, unknown>).items as Array<Record<string, unknown>>)[0];
  assertEquals([item.account_id, item.old_balance, item.new_balance], [USD_FUND, 1000, 750]);
});

freshTest("a screenshot the AI service can't read says so and saves nothing", async () => {
  holdingsAt(100);
  backend.screenshot = { holdings: [] };
  await handler(photoUpdate(7705, "holdings"));
  assert(sent()[0].startsWith("Couldn't read the holdings on that"), sent()[0]);
  assertEquals(backend.tables.bot_proposals.length, 0);
  assertEquals(capturedIntake().length, 0);
});

// A screenshot of ten days ago: ABC at 20 units and 1500 dollars of cash,
// both right on that day.
const STATEMENT_DAY = dubaiDaysAgo(10);
function olderStatement(): void {
  holdingsAt(100);
  backend.screenshot = { holdings: [{ symbol: "ABC", name: "ABC Inc", units: 20, avg_price: 100, currency: "USD" }], cash: 1500, cash_currency: "USD", as_of: STATEMENT_DAY };
}
const fundSold = () => ({ id: "t-sold", household_id: HOUSEHOLD, holding_id: ABC, kind: "sell", trade_date: dubaiDaysAgo(8), funds_account_id: USD_FUND });
const dividendIn = () => ({ id: "d-in", household_id: HOUSEHOLD, holding_id: ABC, status: "received", credited_on: dubaiDaysAgo(7), paid_into_account_id: USD_FUND });

freshTest("an accurate older statement, then a sale and a dividend: nothing proposed, the cash not offered", async () => {
  olderStatement();
  // 5 sold since: the app's 15 is right, and the fund holds the sale and the dividend.
  backend.tables.holding_trades = [fundSold()];
  backend.tables.holding_dividends = [dividendIn()];
  await handler(photoUpdate(7706, "holdings"));
  assert(sent()[0].includes("· ABC Inc: traded on or after the statement's day"), sent()[0]);
  assert(sent()[0].includes("not offered: the fund has moved since the statement's day"), sent()[0]);
  assertEquals(backend.rpcCalls.filter((c) => c.fn === "preview_trade"), []);
  assertEquals(backend.tables.bot_proposals, []);
});

freshTest("a dividend paid into the fund since the statement's day holds its cash back", async () => {
  olderStatement();
  backend.tables.holdings[0].quantity = 20;
  backend.tables.holding_dividends = [dividendIn()];
  await handler(photoUpdate(7707, "holdings"));
  assert(sent()[0].includes("Everything matches"), sent()[0]);
  assert(sent()[0].includes("not offered"), sent()[0]);
  assertEquals(backend.tables.bot_proposals, []);
});

freshTest("a fund balance confirmed on or after the statement's day holds its cash back", async () => {
  olderStatement();
  backend.tables.holdings[0].quantity = 20;
  backend.tables.accounts.find((a) => a.id === USD_FUND)!.balance_as_of = `${STATEMENT_DAY}T12:00:00+04:00`;
  await handler(photoUpdate(7708, "holdings"));
  assert(sent()[0].includes("not offered"), sent()[0]);
  assertEquals(backend.tables.bot_proposals, []);
});

freshTest("an older statement with nothing since offers its cash as of the statement's day", async () => {
  olderStatement();
  backend.tables.holdings[0].quantity = 20;
  backend.tables.accounts.find((a) => a.id === USD_FUND)!.balance_as_of = `${dubaiDaysAgo(30)}T12:00:00+04:00`;
  // A trade through another fund, and one before the statement, move nothing here.
  backend.tables.holding_trades = [{ ...fundSold(), id: "t-old", trade_date: dubaiDaysAgo(12) }, { ...fundSold(), id: "t-other", holding_id: "h-other", funds_account_id: "f-other" }];
  await handler(photoUpdate(7709, "holdings"));
  assert(sent()[0].includes("Everything matches"), sent()[0]);
  const cash = backend.tables.bot_proposals.find((r) => r.kind === "account_balances");
  assert(cash, "the cash was not offered");
  const item = ((cash.payload as Record<string, unknown>).items as Array<Record<string, unknown>>)[0];
  assertEquals([item.account_id, item.new_balance, item.as_of], [USD_FUND, 1500, STATEMENT_DAY]);
});

freshTest("a statement that leaves a buy to record shows its cash and waits for the trade", async () => {
  // 15 in the app, 20 on the statement: a buy to confirm, and cash that
  // already holds its cost.
  olderStatement();
  await handler(photoUpdate(7710, "holdings"));
  assert(sent()[0].includes("· ABC: 5 more units on the statement"), sent()[0]);
  assert(sent()[0].includes("not offered while lines above are left to record or fix"), sent()[0]);
  assertEquals(backend.tables.bot_proposals.map((r) => r.kind), ["trade"]);
});

freshTest("a fund that moved since keeps its balance even with a buy to record", async () => {
  olderStatement();
  backend.tables.holding_dividends = [dividendIn()];
  await handler(photoUpdate(7712, "holdings"));
  assert(sent()[0].includes("· ABC: 5 more units on the statement"), sent()[0]);
  assert(sent()[0].includes("not offered: the fund has moved since the statement's day"), sent()[0]);
  assertEquals(backend.tables.bot_proposals.map((r) => r.kind), ["trade"]);
});

freshTest("a line left for the app holds the cash back", async () => {
  olderStatement();
  backend.tables.holdings[0].quantity = 20;
  // A stock not in the app, its currency unread: a first buy to record in the app.
  (backend.screenshot as { holdings: unknown[] }).holdings.push({ symbol: "NEWS", name: "Newstock", units: 3, avg_price: 10, currency: null });
  await handler(photoUpdate(7713, "holdings"));
  assert(sent()[0].includes("· Newstock: not in the app"), sent()[0]);
  assert(sent()[0].includes("not offered while lines above are left to record or fix"), sent()[0]);
  assertEquals(backend.tables.bot_proposals, []);
});

freshTest("a different average alone leaves the cash offered", async () => {
  olderStatement();
  backend.tables.holdings[0].quantity = 20;
  backend.tables.holdings[0].avg_price = 80;
  await handler(photoUpdate(7714, "holdings"));
  assert(sent()[0].includes("same units, a different average"), sent()[0]);
  assertEquals(backend.tables.bot_proposals.map((r) => r.kind), ["account_balances"]);
});

for (const table of ["holding_trades", "holding_dividends"]) {
  freshTest(`a failed read of ${table} says so and offers nothing`, async () => {
    olderStatement();
    backend.tables.holdings[0].quantity = 20;
    backend.faults.failReads = [table];
    await handler(photoUpdate(7711, "holdings"));
    assertEquals(sent(), [TRADE_READ_FAILED]);
    assertEquals(backend.tables.bot_proposals, []);
  });
}
