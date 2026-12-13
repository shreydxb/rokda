// A broker statement sent to the bot (statementMessages.ts), driven through
// the real handler against the fake backend (testing/harness.ts): a
// spreadsheet or a captioned screenshot is compared with the holdings and
// answered with a summary and the trades that explain the differences, each
// recorded as from a statement; nothing is saved without a yes.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { ABC, backend, capturedIntake, documentUpdate, freshTest, handler, photoUpdate, tradeFixtures, USD_FUND } from "./testing/harness.ts";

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
  assert(String(proposals[0].source_ref).endsWith(":s0"), String(proposals[0].source_ref));
});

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
