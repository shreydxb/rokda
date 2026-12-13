// Reading a holdings statement (statementRead.ts): a spreadsheet's header row
// found by its column names, its rows read; a screenshot's reading checked
// and tidied. Made-up files with the columns broker downloads use.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  isHoldingsCaption,
  isSpreadsheet,
  linesFromRows,
  parseCsv,
  readScreenshotBody,
  rowsOfFile,
  statementDay,
  statementNumber,
} from "./statementRead.ts";

Deno.test("only a spreadsheet, or a photo captioned holdings, is a statement", () => {
  assert(isSpreadsheet("holdings.CSV"));
  assert(isSpreadsheet("export.xlsx"));
  assert(!isSpreadsheet("receipt.pdf"));
  assert(isHoldingsCaption("my holdings today"));
  assert(isHoldingsCaption("Portfolio"));
  assert(!isHoldingsCaption("card statement"));
  assert(!isHoldingsCaption(null));
});

Deno.test("a CSV with quoted figures is read into lines", () => {
  const csv = 'Instrument,Qty.,Avg. cost,LTP,Cur. val\r\n"EXCO",10,"1,000.50",1100,11000\r\nSAMPLE,5,200,210,1050\r\n';
  const read = linesFromRows(parseCsv(csv));
  assert(read);
  assertEquals(read.lines, [
    { symbol: "EXCO", name: null, units: 10, avgPrice: 1000.5, currency: null },
    { symbol: "SAMPLE", name: null, units: 5, avgPrice: 200, currency: null },
  ]);
});

Deno.test("the heading row is found below a title, the date above it read, and a total row ends it", () => {
  const rows = [
    ["Equity holdings statement as on 13-12-2026"],
    [""],
    ["Symbol", "ISIN", "Quantity Available", "Quantity Pledged", "Average Price", "Previous Closing Price"],
    ["EXCO", "XX0000000001", "10", "2", "100.25", "120"],
    ["TOTAL", "", "", "", "", ""],
    ["NOTE", "", "1", "", "1", ""],
  ];
  const read = linesFromRows(rows);
  assert(read);
  assertEquals(read.asOf, "2026-12-13");
  assertEquals(read.lines, [{ symbol: "EXCO", name: null, units: 10, avgPrice: 100.25, currency: null }]);
});

Deno.test("a spreadsheet with no holdings heading is not a statement", () => {
  assertEquals(linesFromRows([["Date", "Narration", "Amount"], ["01-12-2026", "Salary", "100"]]), null);
});

Deno.test("an xlsx download is read, sheet by sheet", async () => {
  const XLSX = await import("npm:xlsx@0.18.5");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Summary"], ["nothing here"]]), "Summary");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Stock Name", "Quantity", "Average Buy Price", "Currency"], ["Example Co", 3, 250.5, "usd"]]), "Equity");
  const bytes = new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));
  const read = linesFromRows(await rowsOfFile(bytes, "holdings.xlsx"));
  assert(read);
  assertEquals(read.lines, [{ symbol: null, name: "Example Co", units: 3, avgPrice: 250.5, currency: "USD" }]);
});

Deno.test("figures and days as statements write them", () => {
  assertEquals(statementNumber("₹ 1,234.50"), 1234.5);
  assertEquals(statementNumber("(12)"), -12);
  assertEquals(statementNumber("n/a"), null);
  assertEquals(statementNumber(""), null);
  assertEquals(statementDay("As of 13 Dec 2026"), "2026-12-13");
  assertEquals(statementDay("2026-12-13"), "2026-12-13");
  assertEquals(statementDay("13/12/2026"), "2026-12-13");
  assertEquals(statementDay("no date"), null);
});

Deno.test("a screenshot's reading keeps what it could read and the cash", () => {
  const read = readScreenshotBody({
    holdings: [
      { symbol: "EXCO", name: "Example Co", units: 4, avg_price: "120.50", currency: "usd" },
      { symbol: null, name: null, units: 1, avg_price: 1 },
      "junk",
    ],
    cash: 300,
    cash_currency: null,
    as_of: "13 Dec",
  });
  assert(read);
  assertEquals(read.lines, [{ symbol: "EXCO", name: "Example Co", units: 4, avgPrice: 120.5, currency: "USD" }]);
  assertEquals(read.cash, { amount: 300, currency: "USD" });
  assertEquals(read.asOf, null);
  assertEquals(readScreenshotBody(null), null);
});
