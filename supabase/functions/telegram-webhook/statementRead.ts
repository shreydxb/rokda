// Reading a broker's holdings statement into lines (SHR-372; share trades
// step 5; docs/superpowers/plans/2026-12-13-share-trades-statement-check.md).
// A spreadsheet download (.csv or .xlsx) is read here, with no AI call: the
// header row is found by its column names and every row under it read. A
// screenshot of a broker app's holdings is read by the AI service, as a
// receipt is (statementMessages.ts sends it, with SCREENSHOT_PROMPT, and
// readScreenshotBody tidies the answer). Nothing here reads the database. statementCheck.ts compares what comes out with the app.
//
// The column names are the ones broker downloads commonly use; they are to
// be checked against the household's own downloads, which stay out of this
// public repository.
import type { StatementLine } from "./statementCheck.ts";

export type StatementRead = {
  lines: StatementLine[];
  // The day the statement is for, YYYY-MM-DD, when it says.
  asOf: string | null;
  // The broker's cash, when the statement shows it.
  cash: { amount: number; currency: string } | null;
};

const SPREADSHEET = /\.(csv|xlsx)$/i;

export function isSpreadsheet(fileName: string | null | undefined): boolean {
  return SPREADSHEET.test(String(fileName ?? ""));
}

// A photo is a receipt unless its caption says it is holdings. "statement"
// alone is not enough: card statements are sent to the bot too.
export function isHoldingsCaption(caption: string | null | undefined): boolean {
  return /\b(holdings?|portfolio)\b/i.test(String(caption ?? ""));
}

// ---------------------------------------------------------------- spreadsheets

/** A CSV file's rows, quotes and doubled quotes honoured. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const words = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();

// Which column holds what, by its heading. The first heading that fits wins,
// so a column for the units held is taken before one for units pledged.
const COLUMNS: Record<"symbol" | "name" | "units" | "avg" | "currency", RegExp[]> = {
  symbol: [/^(symbol|trading symbol|tradingsymbol|instrument|ticker|scrip|scrip code)$/],
  name: [/^(name|company|company name|stock|stock name|security|security name|instrument name)$/],
  units: [/^(quantity available|qty available|available qty)$/, /^(qty|quantity|units|shares|no of shares|holding qty|net qty)$/],
  avg: [/^(avg cost|average cost|avg price|average price|avg buy price|average buy price|buy avg|avg)$/],
  currency: [/^currency$/],
};

function findColumn(headings: string[], key: keyof typeof COLUMNS): number {
  for (const pattern of COLUMNS[key]) {
    const at = headings.findIndex((h) => pattern.test(h));
    if (at >= 0) return at;
  }
  return -1;
}

/** A figure as a statement writes it: "1,234.50", "₹ 1,234.5", "(12)" for minus. */
export function statementNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").trim();
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text) || /^-/.test(text);
  const digits = text.replace(/[^0-9.]/g, "");
  if (!digits || !/^\d*\.?\d+$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// A day written in the lines above the table ("Holdings as on 13-12-2026",
// "As of 13 Dec 2026"), as YYYY-MM-DD; day before month, as Indian and UAE
// brokers write it.
export function statementDay(text: string): string | null {
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/.exec(text);
  if (dmy && Number(dmy[2]) <= 12) return `${dmy[3]}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
  const named = /\b(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s,-]*(\d{4})\b/i.exec(text);
  if (named) {
    const month = MONTHS.indexOf(named[2].toLowerCase());
    if (month >= 0) return `${named[3]}-${pad(month + 1)}-${pad(Number(named[1]))}`;
  }
  return null;
}

/**
 * A spreadsheet's rows as statement lines, or null when no row looks like a
 * holdings heading (it is then not a holdings statement, and goes the way any
 * other file does). Rows stop at the first empty one or a total.
 */
export function linesFromRows(rows: unknown[][]): StatementRead | null {
  const at = rows.findIndex((row) => {
    const headings = row.map(words);
    return (findColumn(headings, "symbol") >= 0 || findColumn(headings, "name") >= 0) && findColumn(headings, "units") >= 0 &&
      findColumn(headings, "avg") >= 0;
  });
  if (at < 0) return null;
  const headings = rows[at].map(words);
  const col = {
    symbol: findColumn(headings, "symbol"),
    name: findColumn(headings, "name"),
    units: findColumn(headings, "units"),
    avg: findColumn(headings, "avg"),
    currency: findColumn(headings, "currency"),
  };
  const cell = (row: unknown[], i: number) => (i >= 0 ? String(row[i] ?? "").trim() : "");
  const lines: StatementLine[] = [];
  for (const row of rows.slice(at + 1)) {
    if (row.every((c) => String(c ?? "").trim() === "")) break;
    const symbol = cell(row, col.symbol) || null;
    const name = cell(row, col.name) || null;
    if (/^total\b/i.test(symbol ?? name ?? "")) break;
    lines.push({
      symbol,
      name,
      units: statementNumber(row[col.units]),
      avgPrice: statementNumber(row[col.avg]),
      currency: cell(row, col.currency).toUpperCase() || null,
    });
  }
  const above = rows.slice(0, at).map((r) => r.map((c) => String(c ?? "")).join(" ")).join("\n");
  return { lines, asOf: statementDay(above), cash: null };
}

/** A downloaded spreadsheet's rows. */
export async function rowsOfFile(bytes: Uint8Array, fileName: string): Promise<unknown[][]> {
  if (/\.csv$/i.test(fileName)) return parseCsv(new TextDecoder().decode(bytes));
  // Loaded only for a spreadsheet, so it costs nothing on any other message.
  const XLSX = await import("npm:xlsx@0.18.5");
  const book = XLSX.read(bytes, { type: "array" });
  const rows: unknown[][] = [];
  // Every sheet, one after another: a broker may put equity holdings on a
  // sheet of their own.
  for (const name of book.SheetNames) {
    const sheet = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: true, defval: "" }) as unknown[][];
    const read = linesFromRows(sheet);
    if (read) return sheet;
    rows.push(...sheet);
  }
  return rows;
}

// ----------------------------------------------------------------- screenshots

export const SCREENSHOT_PROMPT =
  `This is a screenshot of a share broker's holdings list. Read every holding on it. ` +
  `Respond with ONLY a JSON object, no markdown, matching exactly: ` +
  `{"holdings": [{"symbol": string|null, "name": string|null, "units": number|null, "avg_price": number|null, "currency": string|null}], "cash": number|null, "cash_currency": string|null, "as_of": "YYYY-MM-DD"|null} ` +
  `"units" is the number of shares held; "avg_price" is the average buy price per share (often labelled average, avg cost or buy price), never the current price or the market value. ` +
  `"currency" is the currency of the prices, as a code ("USD", "INR", "AED"), when the screen shows or clearly implies it. ` +
  `"cash" is the cash or buying power shown for the account, if any. "as_of" is a date shown on the screen, if any. ` +
  `If a figure is cut off or unclear, use null rather than guessing. Never invent a holding that is not on the screen.`;

const numberOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : statementNumber(v));
const textOrNull = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** What the AI service returned for a screenshot, as a statement. */
export function readScreenshotBody(raw: unknown): StatementRead | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  const holdings = Array.isArray(body.holdings) ? body.holdings : [];
  const lines = holdings
    .filter((h): h is Record<string, unknown> => typeof h === "object" && h !== null)
    .map((h) => ({
      symbol: textOrNull(h.symbol),
      name: textOrNull(h.name),
      units: numberOrNull(h.units),
      avgPrice: numberOrNull(h.avg_price),
      currency: textOrNull(h.currency)?.toUpperCase() ?? null,
    }))
    .filter((l) => l.symbol || l.name);
  const cash = numberOrNull(body.cash);
  const cashCurrency = textOrNull(body.cash_currency)?.toUpperCase() ?? lines.find((l) => l.currency)?.currency ?? null;
  const asOf = typeof body.as_of === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.as_of) ? body.as_of : null;
  return { lines, asOf, cash: cash !== null && cash >= 0 && cashCurrency ? { amount: cash, currency: cashCurrency } : null };
}
