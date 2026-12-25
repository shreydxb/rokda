// Pulls a real, timestamped FX rate and real instrument prices for every
// holding that has opted in (price_symbol + price_provider set). Never
// invents a number: a failed pull leaves the previous value in place and
// records the failure, so staleness is visible rather than silently masked.
//
// Runs at 3am Gulf time from Monday to Saturday (schedule_all_jobs), after
// the US close at midnight or 1am and the NSE close at 2pm the day before;
// at 6pm from Monday to Friday for Yahoo's holdings alone (`only`), so the
// day's Indian close shows that evening (SHR-482); and on demand from the
// Wealth screen's "Refresh" button.
import "jsr:@supabase/functions-js@2.117.2/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.117.2";
import { householdToday } from "../_shared/applib/day.js";
import { historyRowsFromEcb } from "../_shared/applib/fxHistory.js";
import { providerFetch } from "../_shared/providerFetch.ts";
import { navQuoteTime, quoteTime } from "../_shared/quoteTime.ts";
import { redactSecrets } from "../_shared/redactSecrets.ts";
import { bearerToken, presentedSchedulerSecret, schedulerSecretMatches, sessionPassedSecondStep } from "../_shared/requestAuth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TWELVEDATA_API_KEY = Deno.env.get("TWELVEDATA_API_KEY");

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

// AED-USD is a hard peg (3.6725, fixed by the UAE Central Bank since 1997),
// so only the rupee rate is fetched. The database applies the peg when it
// values a holding (private.holding_value_aed, through set_holding_price).

// lastRateInUse: on a failure, whether rupee holdings are still valued at the
// last rate. They are valued from the households' rate alone, so not when only
// the latest rate or the history was refused (SHR-455).
async function refreshFx(): Promise<{ ok: boolean; rate: number | null; error?: string; lastRateInUse?: boolean }> {
  const { data: existing } = await supabase
    .from("fx_rates")
    .select("*")
    .eq("base", "AED")
    .eq("quote", "INR")
    .maybeSingle();

  try {
    // Keyless, free, daily-refreshed. AED-USD is the fixed peg above, so
    // INR is the only rate worth pulling.
    const res = await providerFetch("https://open.er-api.com/v6/latest/AED", {}, timing.requestMs);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const rate = body?.rates?.INR;
    if (typeof rate !== "number") throw new Error("Response had no INR rate");

    // Every write is made, and each one the database refuses is said: a rate
    // it didn't keep must not read as refreshed (SHR-430).
    const refused: string[] = [];
    const fetchedAt = new Date().toISOString();
    const { error: latestError } = await supabase.from("fx_rates").upsert({
      base: "AED",
      quote: "INR",
      rate,
      fetched_at: fetchedAt,
      fetch_error: null,
      fail_count: 0,
    });
    if (latestError) refused.push(`the latest rate wasn't saved: ${latestError.message}`);

    // The day's rate in the history too, so a payment dated today is
    // estimated at today's rate long after the latest one has moved on
    // (SHR-321). A failed write here leaves the latest rate current.
    const { error: historyError } = await supabase.from("fx_rate_history").upsert(
      { base: "AED", quote: "INR", day: householdToday(new Date(fetchedAt)), rate, source: "open.er-api", fetched_at: fetchedAt },
      { onConflict: "base,quote,day" },
    );
    if (historyError) refused.push(`the day's rate wasn't kept in the history: ${historyError.message}`);

    // Every household shows the same market rate — this is what replaces
    // the one-time manual WebSearch conversion the currency toggle used.
    const { error: householdsError } = await supabase
      .from("households")
      .update({ inr_per_aed: rate, inr_rate_set_at: fetchedAt, inr_rate_source: "auto" })
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (householdsError) refused.push(`the households' rate wasn't updated: ${householdsError.message}`);

    return refused.length
      ? { ok: false, rate, error: refused.join("; "), lastRateInUse: Boolean(householdsError) }
      : { ok: true, rate };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("fx_rates").upsert({
      base: "AED",
      quote: "INR",
      rate: existing?.rate ?? null,
      fetched_at: existing?.fetched_at ?? null,
      fetch_error: message,
      fail_count: (existing?.fail_count ?? 0) + 1,
    });
    // Fall back to whatever rate is already on record so holdings priced in
    // INR can still be converted today, even though this run's pull failed.
    return { ok: false, rate: existing?.rate ?? null, error: message, lastRateInUse: true };
  }
}

// The first day the rupee history reaches back to: far enough for the
// payments recorded since the household started using Rokda.
const FX_HISTORY_FROM = "2025-01-01";

// Fills the rupee history for the days before the daily refresh began, once,
// from the ECB's reference rates (Frankfurter, keyless), converted through the
// dollar peg. A day the daily refresh already recorded is kept. Skipped once
// any ECB day is on record; a failure is reported and changes nothing, and
// the next run tries again.
async function backfillFxHistory(): Promise<{ ok: boolean; added?: number; skipped?: boolean; error?: string }> {
  const { count, error: countError } = await supabase
    .from("fx_rate_history")
    .select("day", { count: "exact", head: true })
    .eq("base", "AED")
    .eq("quote", "INR")
    .eq("source", "ecb");
  if (countError) return { ok: false, error: countError.message };
  if ((count ?? 0) > 0) return { ok: true, skipped: true };
  try {
    const res = await providerFetch(`https://api.frankfurter.dev/v1/${FX_HISTORY_FROM}..?base=USD&symbols=INR`, {}, timing.requestMs);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = historyRowsFromEcb(await res.json());
    if (!rows.length) throw new Error("Response had no INR rates");
    const { error } = await supabase.from("fx_rate_history").upsert(rows, { onConflict: "base,quote,day", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { ok: true, added: rows.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

type Holding = {
  id: string;
  currency: string;
  price_symbol: string;
  price_provider: "twelvedata" | "coingecko" | "mfapi" | "yahoo";
  price_fetch_fail_count: number;
};

// quotedAt is when the provider says the price was quoted: an exchange's last
// trade, or the date a fund's NAV is for. It is what priced_at records, so a
// stale quote reads as stale however recently it was fetched. Null when the
// provider gave no usable time.
type PriceResult = { price: number; dayChangePct: number | null; quotedAt: string | null } | { error: string };

// A provider's price, or null when it gave none. Number(null) and Number("")
// are both 0, so an empty field read as a number would be stored as a price
// of zero, written over the real one and into the day's history (SHR-430).
// No holding the feed prices is worth nothing, so zero is no price either.
function quotedPrice(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) return null;
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : null;
}

// How long a provider gets to answer, how long a whole run may take, and
// Twelve Data's pause between batches. The nightly job stops waiting at 120 s,
// and the writes come after the last request, so the run's requests get 100.
// Replaceable so tests need not wait.
export const timing = {
  requestMs: 10_000,
  budgetMs: 100_000,
  twelveDataPauseMs: 61_000,
  sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

// Twelve Data's free tier caps at 8 credits/minute, and each symbol in a
// multi-symbol /quote call consumes its own credit — a batch of 12 blows
// straight past that limit and comes back as a global error (every symbol
// then reads as "not found", not a real per-symbol result). Chunk to 8 per
// call and pace a minute apart so real batches larger than 8 still succeed
// instead of failing outright.
const TWELVEDATA_BATCH_SIZE = 8;

async function fetchTwelveDataBatch(symbols: string[]): Promise<Record<string, PriceResult>> {
  const out: Record<string, PriceResult> = {};
  try {
    const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(symbols.join(","))}&apikey=${TWELVEDATA_API_KEY}`;
    const res = await providerFetch(url, {}, timing.requestMs);
    const body = await res.json();
    // Single symbol comes back as one object; multiple as {symbol: object}.
    const bySymbol = symbols.length === 1 ? { [symbols[0]]: body } : body;
    for (const s of symbols) {
      const row = bySymbol[s];
      if (!row || row.status === "error" || row.code) {
        out[s] = { error: row?.message ?? "Symbol not found" };
        continue;
      }
      const price = quotedPrice(row.close);
      const pct = row.percent_change != null ? Number(row.percent_change) : null;
      out[s] = price !== null ? { price, dayChangePct: pct, quotedAt: quoteTime(row.last_quote_at ?? row.timestamp) } : { error: "No price in response" };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    for (const s of symbols) out[s] = { error: message };
  }
  return out;
}

// Whether a request, after waiting `wait` ms, can still finish by the run's
// deadline. One that can't is not started: its holdings are left as they are
// and the next run starts with them.
function hasTime(deadline: number, wait = 0): boolean {
  return deadline - Date.now() >= wait + timing.requestMs;
}

// A symbol missing from the answer was not reached before the deadline.
async function fetchTwelveData(symbols: string[], deadline: number): Promise<Record<string, PriceResult>> {
  if (!TWELVEDATA_API_KEY) {
    const out: Record<string, PriceResult> = {};
    for (const s of symbols) out[s] = { error: "TWELVEDATA_API_KEY not configured" };
    return out;
  }
  const out: Record<string, PriceResult> = {};
  for (let i = 0; i < symbols.length; i += TWELVEDATA_BATCH_SIZE) {
    if (!hasTime(deadline, i > 0 ? timing.twelveDataPauseMs : 0)) break;
    if (i > 0) await timing.sleep(timing.twelveDataPauseMs);
    Object.assign(out, await fetchTwelveDataBatch(symbols.slice(i, i + TWELVEDATA_BATCH_SIZE)));
  }
  return out;
}

async function fetchCoinGecko(ids: string[]): Promise<Record<string, PriceResult>> {
  const out: Record<string, PriceResult> = {};
  try {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`;
    const res = await providerFetch(url, {}, timing.requestMs);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    for (const id of ids) {
      const row = body[id];
      const price = typeof row?.usd === "number" ? quotedPrice(row.usd) : null;
      if (price === null) {
        out[id] = { error: "Coin not found" };
        continue;
      }
      out[id] = {
        price,
        dayChangePct: typeof row.usd_24h_change === "number" ? row.usd_24h_change : null,
        quotedAt: quoteTime(row.last_updated_at),
      };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    for (const id of ids) out[id] = { error: message };
  }
  return out;
}

async function fetchMfapi(schemeCode: string): Promise<PriceResult> {
  try {
    const res = await providerFetch(`https://api.mfapi.in/mf/${encodeURIComponent(schemeCode)}`, {}, timing.requestMs);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const rows = body?.data;
    if (!Array.isArray(rows) || rows.length === 0) throw new Error("No NAV history for this scheme code");
    const price = quotedPrice(rows[0].nav);
    const prev = rows.length > 1 ? quotedPrice(rows[1].nav) : null;
    const dayChangePct = price !== null && prev !== null ? ((price - prev) / prev) * 100 : null;
    return price !== null ? { price, dayChangePct, quotedAt: navQuoteTime(rows[0].date) } : { error: "No NAV in response" };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

// Yahoo Finance's undocumented chart endpoint — no key, no published rate
// limit, but no SLA either: it's here only because Twelve Data's free tier
// doesn't reach NSE-listed India equities or DFM-listed UAE equities at
// all. US/global equities and commodities stay on Twelve Data, which is
// documented and already verified working. Symbol is Yahoo's own ticker
// (e.g. "RELIANCE.NS" for NSE, "EMAAR.AE" for Dubai, plain "AAPL" for US).
async function fetchYahoo(symbol: string): Promise<PriceResult> {
  try {
    const res = await providerFetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" },
    }, timing.requestMs);
    const body = await res.json();
    if (!res.ok || body?.chart?.error) {
      throw new Error(body?.chart?.error?.description ?? `HTTP ${res.status}`);
    }
    const meta = body?.chart?.result?.[0]?.meta;
    const price = quotedPrice(meta?.regularMarketPrice);
    const pct = meta?.regularMarketChangePercent != null ? Number(meta.regularMarketChangePercent) : null;
    return price !== null ? { price, dayChangePct: pct, quotedAt: quoteTime(meta?.regularMarketTime) } : { error: "No price in response" };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

async function refreshHoldings(deadline: number, only: "yahoo" | null) {
  // A holding its trades sold to zero is closed: it keeps its history and
  // needs no price. One without trades (version 0, or negative once a fresh
  // start was undone) is priced whatever its units, so a zero typed by hand
  // values it at zero.
  //
  // The holdings tried longest ago come first, so the ones a run had no time
  // for head the next run (SHR-430), ahead of those it tried and failed
  // (SHR-475).
  let read = supabase
    .from("holdings")
    .select("id, currency, price_symbol, price_provider, price_fetch_fail_count")
    .not("price_symbol", "is", null)
    .not("price_provider", "is", null)
    .or("quantity.is.null,quantity.gt.0,trades_version.lte.0");
  if (only) read = read.eq("price_provider", only);
  const { data, error } = await read.order("price_attempted_at", { ascending: true, nullsFirst: true });
  if (error) return { ok: false, error: error.message, updated: 0, failed: 0, notSaved: [], notReached: [], historyCaptured: 0 };
  const holdings = (data ?? []) as Holding[];

  const byProvider = new Map<string, Holding[]>();
  for (const h of holdings) {
    if (!byProvider.has(h.price_provider)) byProvider.set(h.price_provider, []);
    byProvider.get(h.price_provider)!.push(h);
  }

  // The providers are asked side by side, each its own requests in turn, so
  // Twelve Data's minute between batches holds up no one else.
  const results = new Map<string, PriceResult>(); // holding id -> result
  await Promise.all([
    (async () => {
      const twelvedata = byProvider.get("twelvedata") ?? [];
      if (!twelvedata.length) return;
      // Multiple holdings (different lots) can share the same symbol —
      // dedupe before spending API credits, then fan the shared result back
      // out to every holding that uses it.
      const prices = await fetchTwelveData([...new Set(twelvedata.map((h) => h.price_symbol))], deadline);
      for (const h of twelvedata) if (prices[h.price_symbol]) results.set(h.id, prices[h.price_symbol]);
    })(),
    (async () => {
      const coingecko = byProvider.get("coingecko") ?? [];
      if (!coingecko.length || !hasTime(deadline)) return;
      const prices = await fetchCoinGecko(coingecko.map((h) => h.price_symbol));
      for (const h of coingecko) results.set(h.id, prices[h.price_symbol] ?? { error: "No response" });
    })(),
    (async () => {
      for (const h of byProvider.get("mfapi") ?? []) {
        if (!hasTime(deadline)) return;
        results.set(h.id, await fetchMfapi(h.price_symbol));
      }
    })(),
    (async () => {
      for (const h of byProvider.get("yahoo") ?? []) {
        if (!hasTime(deadline)) return;
        results.set(h.id, await fetchYahoo(h.price_symbol));
      }
    })(),
  ]);

  let updated = 0;
  let failed = 0;
  let historyCaptured = 0;
  const notSaved: string[] = [];
  const notReached: string[] = [];
  const nowIso = new Date().toISOString();

  // Marked before the prices are written, so a run cut off part-way still
  // gives the holdings it skipped their turn. If the database refuses this,
  // only the next run's order is lost.
  const tried = holdings.filter((h) => results.has(h.id)).map((h) => h.id);
  if (tried.length) {
    const { error: markError } = await supabase.from("holdings").update({ price_attempted_at: nowIso }).in("id", tried);
    if (markError) console.error("Marking the holdings tried failed:", markError.message);
  }

  // Saved and shown on Wealth; a network error quotes the request's address,
  // which carries Twelve Data's key (SHR-412). A failure the database won't
  // record either is still counted and returned.
  const saveFailure = (h: Holding, message: string) =>
    supabase
      .from("holdings")
      .update({ price_fetch_error: redactSecrets(message), price_fetch_fail_count: h.price_fetch_fail_count + 1 })
      .eq("id", h.id);

  for (const h of holdings) {
    const result = results.get(h.id);
    if (!result) {
      notReached.push(h.id);
      continue;
    }
    if ("error" in result) {
      failed++;
      await saveFailure(h, result.error);
      continue;
    }

    // set_holding_price writes the price and works the AED value, and today's
    // history point (dated the household's day), from the holding's units as
    // they are at that moment, under a row lock. Working it here from units
    // read at the start of the run could write over a trade saved since
    // (docs/decisions.md, "The price feed values a holding as it writes"). A
    // holding with no units, or a rupee one with no rate, keeps its entered
    // value: nothing is guessed.
    //
    // priced_at is how old the price is, and staleness (isStale,
    // daysSincePriced) is measured against it: the provider's quote time,
    // not this run's. A quote with no usable time leaves priced_at where
    // it was, so the holding goes on ageing rather than looking fresh.
    // The holdings_sync_priced_at trigger mirrors priced_at onto
    // last_refreshed for any remaining legacy reader.
    const { data: valueAed, error: writeError } = await supabase.rpc("set_holding_price", {
      p_holding_id: h.id,
      p_price: result.price,
      p_day_change_pct: result.dayChangePct,
      p_quoted_at: result.quotedAt ?? null,
      p_fetched_at: nowIso,
    });
    // Only a price the database kept counts as updated (SHR-430).
    if (writeError) {
      failed++;
      notSaved.push(h.id);
      await saveFailure(h, `Price came in but wasn't saved: ${writeError.message}`);
      continue;
    }
    updated++;
    if (valueAed !== null) historyCaptured++;
  }
  return { ok: true, updated, failed, notSaved, notReached, historyCaptured };
}

// The Wealth screen calls this from the browser (supabase.functions.invoke),
// which sends a CORS preflight first. The preflight is answered here without
// doing any work. The handler used to treat every request alike, so a
// preflight that reached it ran a whole refresh, and no answer carried CORS
// headers, which a browser needs before it hands the result to the page.
// CORS is not the security boundary -- the token check below is.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

// Two callers may refresh: the scheduled jobs, which send the vault's scheduler
// secret, and a signed-in member of a household pressing Refresh. verify_jwt
// is off (the job sends no JWT), so anyone who can reach the URL gets here:
// the publishable key's anonymous role, any login, or no credentials at all,
// each able to spend the price feed's daily quota and rewrite every
// household's FX rate. A request that presents a scheduler secret is judged
// on that alone, so a wrong secret is refused even beside a valid login. A
// user token is checked with the Auth server, which verifies its signature,
// before its membership is looked up.
async function callerMayRefresh(req: Request): Promise<boolean> {
  const presented = presentedSchedulerSecret(req);
  if (presented !== null) return await schedulerSecretMatches(presented, () => supabase.rpc("get_scheduler_secret"));
  const token = bearerToken(req);
  if (!token) return false;
  const { data: auth, error } = await supabase.auth.getUser(token);
  if (error || !auth?.user) return false;
  // The membership lookup below uses the service role, which skips the
  // database's own second-step check, so it is made here: a password alone
  // refreshes nothing.
  if (!sessionPassedSecondStep(token)) return false;
  const { data: member, error: memberError } = await supabase
    .from("household_members")
    .select("id")
    .eq("user_id", auth.user.id)
    .limit(1)
    .maybeSingle();
  return !memberError && member !== null;
}

Deno.serve(async (req) => {
  // The run must answer before its caller gives up on it (the nightly job at
  // 120 s, Supabase at 150), whatever its providers do; the budget counts
  // from the request's arrival.
  const deadline = Date.now() + timing.budgetMs;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "method not allowed" }, 405);
  if (!(await callerMayRefresh(req))) return jsonResponse({ error: "forbidden" }, 403);

  // The evening job asks for Yahoo's holdings alone; every other caller sends
  // nothing to read and gets them all.
  const body = await req.json().catch(() => null);
  const only = body?.only === "yahoo" ? "yahoo" : null;

  // Sequential, not parallel: holdings priced in INR are valued in the
  // database from the household's rate, which refreshFx stores first (or the
  // last good one stays).
  const fx = await refreshFx();
  const fxHistory = await backfillFxHistory();
  const holdings = await refreshHoldings(deadline, only);
  return jsonResponse({ fx, fxHistory, holdings });
});
