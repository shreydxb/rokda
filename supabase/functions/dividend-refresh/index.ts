// SHR-366: the nightly dividend run. Reads what each followed share pays from
// Yahoo (Indian shares) and Alpha Vantage (US-listed shares), records each
// answer through record_dividend_fetch (which keeps every amount on its
// ex-date's share basis and marks what the source still lists), and what NSE
// adds for Indian shares through record_nse_actions (SHR-478), then has the
// database record what each holding earned (earn_dividends). Nothing here
// works out a dividend: the database does, from the trades.
//
// Only the daily job (daily-dividend-refresh) runs this, recognised by the
// scheduler secret it sends from the vault; verify_jwt is off, as for
// fd-accrual and price-refresh. Nothing in the app calls it.
import "jsr:@supabase/functions-js@2.117.2/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.117.2";
import { providerFetch } from "../_shared/providerFetch.ts";
import { redactSecrets } from "../_shared/redactSecrets.ts";
import { presentedSchedulerSecret, schedulerSecretMatches } from "../_shared/requestAuth.ts";
import {
  alphaVantageUrl,
  type FetchResult,
  type FollowedSymbol,
  NSE_URL,
  nseRequestBody,
  type NseResult,
  nseSymbol,
  parseAlphaVantageDividends,
  parseAlphaVantageSplits,
  parseNseActions,
  parseYahooChart,
  planAlphaVantageCalls,
  planYahooSymbols,
  yahooUrl,
} from "./sources.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

// How long a source gets to answer, and how long the run's requests may take
// in all. Supabase stops the function at 150 s and the nightly job stops
// waiting at 120, so however many sources stall, the requests end by 90 and
// the earning step still runs (SHR-454). Alpha Vantage's free key is reported
// to allow five calls a minute, so its calls start twelve seconds apart; all
// five fit in the 90. Replaceable so tests need not wait.
export const timing = {
  requestMs: 10_000,
  budgetMs: 90_000,
  alphaVantageSpacingMs: 12_000,
  sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

// Whether a request, after waiting `wait` ms, can still finish by the run's
// deadline. One that can't is not started: nothing is recorded for its share.
function hasTime(deadline: number, wait = 0): boolean {
  return deadline - Date.now() >= wait + timing.requestMs;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

// A response's JSON, or a thrown error when there is none to read. Yahoo
// answers an unknown symbol with a 404 that still carries its error, which
// the parser reads as a failure.
async function fetchJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const res = await providerFetch(url, init, timing.requestMs);
  const body = await res.json().catch(() => null);
  if (body === null && !res.ok) throw new Error(`HTTP ${res.status}`);
  return body;
}

function failure(err: unknown): { ok: false; error: string } {
  return { ok: false, error: redactSecrets(err instanceof Error ? err.message : String(err)) };
}

async function record(symbol: string, provider: string, kind: "dividends" | "splits", result: FetchResult<unknown>): Promise<boolean> {
  const { error } = await supabase.rpc("record_dividend_fetch", { p_symbol: symbol, p_provider: provider, p_kind: kind, p_result: result });
  return !error && result.ok;
}

// A source's shares, the ones tried longest ago first: a share the last run had no
// time for goes ahead of those it tried, whether they answered or not. The
// last success can't tell those apart when a source is down. Without the
// record of tries the shares are read in the order given.
async function triedLongestAgoFirst(symbols: string[], provider: "yahoo" | "nse"): Promise<string[]> {
  const { data, error } = await supabase
    .from("dividend_feed_state")
    .select("symbol")
    .eq("provider", provider)
    .eq("kind", "dividends")
    .order("last_attempt_at", { ascending: true, nullsFirst: true });
  if (error) console.error(`dividend_feed_state: ${error.message}`);
  // A share never tried is not on record, and -1 puts it first.
  const place = (data ?? []).map((row) => row.symbol);
  return symbols.toSorted((a, b) => place.indexOf(a) - place.indexOf(b));
}

Deno.serve(async (req) => {
  const deadline = Date.now() + timing.budgetMs;
  if (!(await schedulerSecretMatches(presentedSchedulerSecret(req), () => supabase.rpc("get_scheduler_secret")))) {
    return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: JSON_HEADERS });
  }

  const { data: rows, error } = await supabase.rpc("dividend_symbols");
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: JSON_HEADERS });
  }
  const symbols = (Array.isArray(rows) ? rows : []) as FollowedSymbol[];
  const now = new Date();
  let yahoo = 0;
  let alphavantage = 0;
  let failures = 0;
  let skipped = 0;

  // Splits first, so the dividends recorded next are put back on their
  // ex-date's basis from splits the same answer gave.
  const readYahoo = async () => {
    const planned = await triedLongestAgoFirst(planYahooSymbols(symbols, now), "yahoo");
    for (const [i, symbol] of planned.entries()) {
      if (!hasTime(deadline)) {
        skipped += planned.length - i;
        return;
      }
      let parsed: ReturnType<typeof parseYahooChart>;
      try {
        parsed = parseYahooChart(await fetchJson(yahooUrl(symbol), {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" },
        }));
      } catch (err) {
        parsed = { dividends: failure(err), splits: failure(err) };
      }
      const splitsOk = await record(symbol, "yahoo", "splits", parsed.splits);
      const dividendsOk = await record(symbol, "yahoo", "dividends", parsed.dividends);
      yahoo += 1;
      if (!splitsOk || !dividendsOk) failures += 1;
    }
  };

  // NSE, for the same Indian shares. It only adds to what Yahoo gives, so its
  // failures are counted apart.
  const nse = { nse: 0, nse_failures: 0, nse_skipped: 0, nse_unread: 0 };
  const readNse = async () => {
    const listed = planYahooSymbols(symbols, now).filter((symbol) => nseSymbol(symbol) !== null);
    if (!listed.length) return;
    const planned = await triedLongestAgoFirst(listed, "nse");
    for (const [i, symbol] of planned.entries()) {
      if (!hasTime(deadline)) {
        nse.nse_skipped = planned.length - i;
        return;
      }
      const sent = nseSymbol(symbol)!;
      let result: NseResult;
      try {
        result = parseNseActions(await fetchJson(NSE_URL, {
          method: "POST",
          headers: { ...JSON_HEADERS, Accept: "application/json, text/event-stream" },
          body: nseRequestBody(sent, now.toISOString().slice(0, 10)),
        }), sent);
      } catch (err) {
        result = failure(err);
      }
      // The database may refuse an answer that read well: an empty one, for a
      // share that pays.
      const { data, error } = await supabase.rpc("record_nse_actions", { p_symbol: symbol, p_result: result });
      nse.nse += 1;
      if (error || !data?.ok || data.failed) nse.nse_failures += 1;
      if (result.ok) nse.nse_unread += result.unread;
    }
  };

  const key = Deno.env.get("ALPHAVANTAGE_API_KEY");
  const readAlphaVantage = async (key: string) => {
    const calls = planAlphaVantageCalls(symbols, now);
    let nextStart = 0;
    for (const [i, { fn, symbol }] of calls.entries()) {
      const wait = Math.max(0, nextStart - Date.now());
      if (!hasTime(deadline, wait)) {
        skipped += calls.length - i;
        return;
      }
      if (wait > 0) await timing.sleep(wait);
      nextStart = Date.now() + timing.alphaVantageSpacingMs;
      let result: FetchResult<unknown>;
      try {
        const body = await fetchJson(alphaVantageUrl(fn, symbol, key));
        result = fn === "DIVIDENDS" ? parseAlphaVantageDividends(body) : parseAlphaVantageSplits(body);
      } catch (err) {
        result = failure(err);
      }
      const ok = await record(symbol, "alphavantage", fn === "DIVIDENDS" ? "dividends" : "splits", result);
      alphavantage += 1;
      if (!ok) failures += 1;
    }
  };

  // Side by side, so one source that stalls doesn't use up the other's time.
  await Promise.all([readYahoo(), readNse(), key ? readAlphaVantage(key) : null]);

  // A failed earning fails the run: the job's own record shows an error
  // status, not a success with the failure inside (SHR-430).
  const { data: earned, error: earnError } = await supabase.rpc("earn_dividends");
  return new Response(
    JSON.stringify({ yahoo, alphavantage, failures, skipped, ...nse, alphavantage_key: Boolean(key), earned: earnError ? { error: earnError.message } : earned }),
    { status: earnError ? 500 : 200, headers: JSON_HEADERS },
  );
});
