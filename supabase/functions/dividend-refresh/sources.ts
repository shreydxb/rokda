// What the dividend feed reads, and which checks it makes on a night.
//
// Yahoo's chart endpoint gives an NSE share's dividends (ex-date and amount,
// no payment date) and its splits, bonus issues included, in one call; its
// past amounts are adjusted for later splits, which the database undoes.
// Alpha Vantage gives a US-listed share's dividends with every date, as paid,
// and its splits in a separate call, on a free key of 25 calls a day. Every
// check asks for the whole history, so a gap of any length is caught up by one
// success, and what a check does not list the source no longer has.
// NSE's public server gives an Indian share's announced dividends too, and the
// split or bonus Yahoo loses when both fall on one day. It only adds to what
// Yahoo gives (SHR-478).
//
// A response that does not read as the source's list, or has an item that
// cannot be read, is a failure, never an empty or shorter list: that would
// read as dividends the source had dropped.

export type DividendItem = {
  ex_date: string;
  amount: number;
  currency: string | null;
  pay_date: string | null;
  record_date: string | null;
  declared_on: string | null;
};

export type SplitItem = { effective_date: string; ratio: number };

export type FetchResult<T> = { ok: true; items: T[]; covered_from: string | null } | { ok: false; error: string };

// One share the feed follows, as dividend_symbols() returns it.
export type FollowedSymbol = {
  symbol: string;
  provider: "yahoo" | "alphavantage";
  held: boolean;
  dividends_last_success_at: string | null;
  splits_last_success_at: string | null;
  ex_passed_since_success: boolean;
  needs_splits: boolean;
};

export type AlphaVantageCall = { fn: "DIVIDENDS" | "SPLITS"; symbol: string };

export function yahooUrl(symbol: string): string {
  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=max&interval=1mo&events=div,split`;
}

export function alphaVantageUrl(fn: "DIVIDENDS" | "SPLITS", symbol: string, key: string): string {
  return `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(key)}`;
}

// A timestamp in seconds as a date in the exchange's own calendar: an Indian
// dividend's ex-date is the day in India, whatever the time in UTC.
function localDate(seconds: number, timeZone: string): string | null {
  if (!Number.isFinite(seconds)) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(seconds * 1000));
  } catch {
    return null;
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// A date as the source writes one, or null: Alpha Vantage writes a missing one
// as "None".
function isoDate(value: unknown): string | null {
  return typeof value === "string" && ISO_DATE.test(value) ? value : null;
}

function earliest(dates: string[]): string | null {
  return dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
}

export function parseYahooChart(body: unknown): { dividends: FetchResult<DividendItem>; splits: FetchResult<SplitItem> } {
  // deno-lint-ignore no-explicit-any
  const chart = (body as any)?.chart;
  const result = chart?.result?.[0];
  if (!result || typeof result !== "object") {
    const error = String(chart?.error?.description ?? chart?.error?.code ?? "no chart in the response");
    return { dividends: { ok: false, error }, splits: { ok: false, error } };
  }
  const timeZone = typeof result.meta?.exchangeTimezoneName === "string" ? result.meta.exchangeTimezoneName : "UTC";
  const currency = typeof result.meta?.currency === "string" ? result.meta.currency : null;
  const coveredFrom = localDate(Number(result.meta?.firstTradeDate), timeZone);

  // A share that never paid has no events at all: no dividends, which the
  // database refuses as an answer for a share it has seen pay.
  let dividends: FetchResult<DividendItem> = { ok: true, items: [], covered_from: coveredFrom };
  for (const event of Object.values(result.events?.dividends ?? {}) as Array<{ amount?: unknown; date?: unknown }>) {
    const exDate = localDate(Number(event?.date), timeZone);
    const amount = Number(event?.amount);
    if (!exDate || !Number.isFinite(amount) || amount < 0) {
      dividends = { ok: false, error: "a dividend in the answer could not be read" };
      break;
    }
    // A zero entry pays nothing, so it earns nothing.
    if (amount > 0) dividends.items.push({ ex_date: exDate, amount, currency, pay_date: null, record_date: null, declared_on: null });
  }
  let splits: FetchResult<SplitItem> = { ok: true, items: [], covered_from: coveredFrom };
  for (const event of Object.values(result.events?.splits ?? {}) as Array<{ numerator?: unknown; denominator?: unknown; date?: unknown }>) {
    const effective = localDate(Number(event?.date), timeZone);
    const ratio = Number(event?.numerator) / Number(event?.denominator);
    if (!effective || !Number.isFinite(ratio) || ratio <= 0) {
      splits = { ok: false, error: "a split in the answer could not be read" };
      break;
    }
    splits.items.push({ effective_date: effective, ratio });
  }
  return { dividends, splits };
}

// Alpha Vantage answers a limit or a bad key at HTTP 200 with a note instead
// of a list ("Information", "Note", "Error Message").
function avList(body: unknown): { ok: true; data: Record<string, unknown>[] } | { ok: false; error: string } {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  if (b && Array.isArray(b.data)) return { ok: true, data: b.data };
  const note = b?.Information ?? b?.Note ?? b?.["Error Message"];
  return { ok: false, error: typeof note === "string" ? note : "no list in the response" };
}

export function parseAlphaVantageDividends(body: unknown): FetchResult<DividendItem> {
  const list = avList(body);
  if (!list.ok) return list;
  const items: DividendItem[] = [];
  for (const row of list.data) {
    const exDate = isoDate(row.ex_dividend_date);
    const amount = Number(row.amount);
    if (!exDate || !Number.isFinite(amount) || amount < 0) return { ok: false, error: "a dividend in the answer could not be read" };
    // A zero entry pays nothing, so it earns nothing.
    if (amount === 0) continue;
    items.push({
      ex_date: exDate,
      amount,
      currency: null,
      pay_date: isoDate(row.payment_date),
      record_date: isoDate(row.record_date),
      declared_on: isoDate(row.declaration_date),
    });
  }
  return { ok: true, items, covered_from: earliest(items.map((d) => d.ex_date)) };
}

export function parseAlphaVantageSplits(body: unknown): FetchResult<SplitItem> {
  const list = avList(body);
  if (!list.ok) return list;
  const items: SplitItem[] = [];
  for (const row of list.data) {
    const effective = isoDate(row.effective_date);
    const ratio = Number(row.split_factor);
    if (!effective || !Number.isFinite(ratio) || ratio <= 0) return { ok: false, error: "a split in the answer could not be read" };
    items.push({ effective_date: effective, ratio });
  }
  return { ok: true, items, covered_from: earliest(items.map((s) => s.effective_date)) };
}

export const NSE_URL = "https://mcp.nseindia.in/bhavcopy/cm/mcp";

// The share as NSE's server must be asked for it, or null for one not listed
// there. It puts the symbol into its own request as it is, so a plain "&"
// gets an empty list and the encoded one gets the share.
export function nseSymbol(symbol: string): string | null {
  return symbol.endsWith(".NS") ? encodeURIComponent(symbol.slice(0, -3)) : null;
}

// The whole history, to the end of next year for what is announced.
export function nseRequestBody(sent: string, today: string): string {
  return JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "get_corporate_actions", arguments: { symbol: sent, fromDate: "2000-01-01", toDate: `${Number(today.slice(0, 4)) + 1}-12-31` } },
  });
}

export type NseResult =
  | { ok: true; dividends: { ex_date: string; amount: number; special: number | null }[]; splits: SplitItem[]; unread: number }
  | { ok: false; error: string };

// "Interim Dividend - Rs 11 Per Share/ Special Dividend - Rs 46 Per Share" is
// 57. Null unless every dividend named has an amount read whole ("Rs 1,000"
// must not read as 1, nor "Rs 1.50," as 1), and every amount is a dividend's.
// The special part is what follows "Special Dividend", 46 here (SHR-484); null
// when the word is anywhere else, short, or joined to another kind ("Final &
// Special Dividend"), as how much is special is then a guess.
const SPECIAL = /(?<!\b(?:interim|final)\s*(?:&|and|[/,+])\s*)\bspecial\s+(?:(?:interim|final)\s+)?$/i;
function nseAmount(purpose: string): { amount: number; special: number | null } | null {
  const parts = [...purpose.matchAll(/([^]*?)Dividend\s*-?\s*R[se]\.?\s*(\d+(?:\.\d+)?)(?!\.?\d|,)/gi)].map((m) => ({ special: SPECIAL.test(m[1]), amount: Number(m[2]) }));
  const total = (list: typeof parts) => Math.round(list.reduce((sum, p) => sum + p.amount, 0) * 1e6) / 1e6;
  const count = (word: RegExp) => purpose.match(word)?.length ?? 0;
  if (parts.length !== count(/dividend/gi) || parts.length !== count(/R[se]\.?\s*\d/gi) || !(total(parts) > 0)) return null;
  const specials = parts.filter((p) => p.special);
  return { amount: total(parts), special: specials.length === count(/special|\bspl\b/gi) ? total(specials) : null };
}

// New shares per old one: "Bonus 1:2" is one more for every two held. NSE's
// own factor is the inverse, rounded to four places (0.6667), so it can only
// check the wording. A bonus in debentures or preference shares isn't one.
function nseRatio(purpose: string, factor: unknown): number | null {
  const bonus = purpose.match(/^\s*Bonus (\d+):(\d+)\s*$/i);
  const split = purpose.match(/From R[se]\.?\s*(\d+(?:\.\d+)?).*To R[se]\.?\s*(\d+(?:\.\d+)?)/i);
  const ratio = bonus ? (Number(bonus[1]) + Number(bonus[2])) / Number(bonus[2]) : split ? Number(split[1]) / Number(split[2]) : NaN;
  return Number.isFinite(ratio) && ratio > 0 && Math.abs(1 / ratio - Number(factor)) < 0.001 ? ratio : null;
}

// NSE's answer for the share asked about. An entry that can't be read is left
// out and counted, not a failure: nothing is dropped only for being missing
// from one answer of NSE's. The day's others of its kind go with it: a split
// without its bonus, or a special dividend without the ordinary one, would
// pass for the whole. An empty list may only mean it doesn't know the
// share, which the database decides.
export function parseNseActions(body: unknown, sent: string): NseResult {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  if (b?.error) return { ok: false, error: String(b.error.message ?? "the call was refused") };
  const text = b?.result?.content?.[0]?.text;
  // deno-lint-ignore no-explicit-any
  let answer: any = null;
  try {
    answer = JSON.parse(text);
  } catch {
    return { ok: false, error: typeof text === "string" ? text : "no answer in the response" };
  }
  if (answer?.error || answer?.warning) return { ok: false, error: String(answer.error || answer.warning) };
  if (answer?.symbol !== sent) return { ok: false, error: "the answer is for another share" };
  if (!Array.isArray(answer.actions)) return { ok: false, error: "no list in the response" };

  const entries: { dividend: boolean; day: string | null; value: number | null; special: number | null }[] = [];
  for (const action of answer.actions) {
    const dividend = action?.actionType === "DIVIDEND";
    if (!dividend && action?.actionType !== "SPLIT" && action?.actionType !== "BONUS") continue;
    const purpose = String(action.purpose ?? "");
    const paid = dividend ? nseAmount(purpose) : null;
    entries.push({ dividend, day: isoDate(action.exDate), value: dividend ? paid?.amount ?? null : nseRatio(purpose, action.adjustmentFactor), special: paid?.special ?? null });
  }
  const read = entries.filter((e) => e.day && !entries.some((x) => x.value === null && x.day === e.day && x.dividend === e.dividend));
  return {
    ok: true,
    dividends: read.filter((e) => e.dividend).map((e) => ({ ex_date: e.day!, amount: e.value!, special: e.special })),
    splits: read.filter((e) => !e.dividend).map((e) => ({ effective_date: e.day!, ratio: e.value! })),
    unread: entries.length - read.length,
  };
}

const DAY = 86_400_000;

function olderThan(at: string | null, days: number, now: Date): boolean {
  return at === null || now.getTime() - Date.parse(at) > days * DAY;
}

// Oldest success first; never checked before anything checked.
function byLastSuccess(key: "dividends_last_success_at" | "splits_last_success_at") {
  return (a: FollowedSymbol, b: FollowedSymbol) => (a[key] ?? "").localeCompare(b[key] ?? "");
}

// Yahoo has no published limit and the price feed already calls it for each
// Indian share after every market day: every held share is checked every night,
// a sold one weekly.
export function planYahooSymbols(symbols: FollowedSymbol[], now: Date): string[] {
  return symbols
    .filter((s) => s.provider === "yahoo" && (s.held || olderThan(s.dividends_last_success_at, 7, now)))
    .map((s) => s.symbol);
}

// At most `budget` Alpha Vantage calls a night, a fifth of the free allowance.
// Dividends first: a share whose ex-date has just passed (so it is earned the
// next morning), then one never checked, then held shares not checked for
// three days, oldest first, then sold ones weekly. While any share's splits
// are due, one call is kept for them: a share whose past amounts just changed
// first, then any not checked for 30 days.
export function planAlphaVantageCalls(symbols: FollowedSymbol[], now: Date, budget = 5): AlphaVantageCall[] {
  const av = symbols.filter((s) => s.provider === "alphavantage");
  const byDividends = byLastSuccess("dividends_last_success_at");
  const seen = new Set<string>();
  const dividends: string[] = [];
  const add = (list: FollowedSymbol[]) => {
    for (const s of list) if (!seen.has(s.symbol)) { seen.add(s.symbol); dividends.push(s.symbol); }
  };
  add(av.filter((s) => s.ex_passed_since_success).sort(byDividends));
  add(av.filter((s) => s.dividends_last_success_at === null));
  add(av.filter((s) => s.held && olderThan(s.dividends_last_success_at, 3, now)).sort(byDividends));
  add(av.filter((s) => !s.held && olderThan(s.dividends_last_success_at, 7, now)).sort(byDividends));

  const splits = [
    ...av.filter((s) => s.needs_splits),
    ...av.filter((s) => !s.needs_splits && olderThan(s.splits_last_success_at, 30, now)).sort(byLastSuccess("splits_last_success_at")),
  ].map((s) => s.symbol);

  const dividendCalls = dividends.slice(0, splits.length ? budget - 1 : budget);
  const splitCalls = splits.slice(0, budget - dividendCalls.length);
  return [
    ...dividendCalls.map((symbol) => ({ fn: "DIVIDENDS" as const, symbol })),
    ...splitCalls.map((symbol) => ({ fn: "SPLITS" as const, symbol })),
  ];
}
