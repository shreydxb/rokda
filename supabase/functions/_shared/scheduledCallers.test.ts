// Who may run fd-accrual and price-refresh, tested against the real handlers.
//
// Both are deployed with verify_jwt = false: the nightly jobs send the vault's
// scheduler secret, not a JWT, so the platform lets every request through and
// the handlers alone decide. Only the network is fake, including the
// get_scheduler_secret RPC, whose answer each test sets.

import { assert, assertEquals } from "jsr:@std/assert@1";
import { SCHEDULER_SECRET_HEADER } from "./requestAuth.ts";

// An unsigned token with the given claims. Nothing here trusts one: the
// handlers send a user token to the Auth server, which knows only USERS.
function fakeJwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}.signature`;
}

const SUPABASE_URL = "http://supabase.test";
const MEMBER_USER = "33333333-3333-4333-8333-333333333333";
const STRANGER_USER = "44444444-4444-4444-8444-444444444444";

// The legacy service-role JWT the jobs used to send. Its claims say
// service_role, but no handler reads claims any more.
const SERVICE = fakeJwt({ role: "service_role", iss: "supabase" });
const ANON = fakeJwt({ role: "anon", iss: "supabase" });
// A member's session after the second sign-in step (aal2), and the same
// member after the password alone (aal1), which may do nothing for the
// household (docs/decisions.md, "Signing in takes a password and a code").
const MEMBER = fakeJwt({ role: "authenticated", sub: MEMBER_USER, aud: "authenticated", aal: "aal2" });
const MEMBER_PASSWORD_ONLY = fakeJwt({ role: "authenticated", sub: MEMBER_USER, aud: "authenticated", aal: "aal1" });
const STRANGER = fakeJwt({ role: "authenticated", sub: STRANGER_USER, aud: "authenticated" });
// Tokens the Auth server recognises as signed-in users.
const USERS: Record<string, string> = { [MEMBER]: MEMBER_USER, [MEMBER_PASSWORD_ONLY]: MEMBER_USER, [STRANGER]: STRANGER_USER };

// What the vault's scheduler_secret holds for the current test, as the
// get_scheduler_secret RPC returns it: a string, null when unset, or a
// database error.
const SCHEDULER_SECRET = "0123456789abcdef".repeat(4);
let vaultSecret: string | null | "error" = SCHEDULER_SECRET;

let requests: string[] = [];

// The holdings price-refresh reads, what Yahoo answers for them, and every
// update the run writes back. Empty unless a test sets them.
let feedHoldings: Record<string, unknown>[] = [];
let yahooMeta: Record<string, unknown> = {};
let holdingPatches: Record<string, unknown>[] = [];
// The holdings each run marked as tried (SHR-475), kept apart from the
// failures it saved.
let attemptMarks: string[][] = [];
// Each price the run writes through set_holding_price, and the filter each
// read of the holdings asked for.
let priceWrites: Record<string, unknown>[] = [];
let holdingFilters: (string | null)[] = [];
// What dividend_symbols answers (null: an empty 204), and what the dividend
// run records and earns.
let dividendSymbols: Record<string, unknown>[] | null = [];
let dividendRecords: Record<string, unknown>[] = [];
let earnCalls = 0;
// The checks on record, as dividend_feed_state lists them: longest ago first.
let feedState: Record<string, unknown>[] = [];
let feedStateOrders: (string | null)[] = [];
// NSE's side of the dividend run (SHR-478): the checks on record, the symbols
// it is asked about, what is recorded, and what the database says to that.
let nseFeedState: Record<string, unknown>[] = [];
let nseAsked: string[] = [];
let nseRecords: Record<string, unknown>[] = [];
let nseRecorded: Record<string, unknown> = { ok: true, listed: 0 };
// The FDs fd-accrual finds, what it wrote to each, and one whose write fails.
let fdAccounts: Record<string, unknown>[] = [];
let fdFilters: string[] = [];
let fdPatches: { id: string | null; body: Record<string, unknown> }[] = [];
let failFdUpdate: string | null = null;
// Database calls refused in this test, by name: "set_holding_price",
// "holdings GET", "holdings PATCH", "fx_rates", "fx_rate_history",
// "households", "dividend_feed_state" or "earn_dividends". And the order each
// read of the holdings asked for.
let refuse = new Set<string>();
let holdingOrders: (string | null)[] = [];
const refusal = (name: string) => json({ code: "42501", message: `refused ${name}` }, 403);
// A provider's answer for this test, by host name, in place of the default
// below.
let providerAnswer: Record<string, (req: Request, url: URL) => Response | Promise<Response>> = {};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// A provider that never answers: the request waits until its caller gives
// up, as a real one does. `body` sends the headers and stalls on the body.
function stall(req: Request, part: "headers" | "body" = "headers"): Promise<Response> {
  const gaveUp = new Promise<never>((_, reject) => req.signal.addEventListener("abort", () => reject(req.signal.reason)));
  if (part === "headers") return gaveUp;
  const body = new ReadableStream({ start: (c) => void gaveUp.catch((err) => c.error(err)) });
  return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "application/json" } }));
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  requests.push(`${req.method} ${url.hostname}${url.pathname}`);
  const answer = providerAnswer[url.hostname];
  if (answer) return await answer(req, url);
  if (url.origin === SUPABASE_URL && url.pathname === "/auth/v1/user") {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const id = USERS[token];
    return id ? json({ id, aud: "authenticated", role: "authenticated" }) : json({ code: 401, message: "invalid JWT" }, 401);
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/rpc/get_scheduler_secret") {
    if (vaultSecret === "error") return json({ code: "42501", message: "permission denied for function get_scheduler_secret" }, 403);
    return json(vaultSecret);
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/household_members") {
    const rows = url.searchParams.get("user_id") === `eq.${MEMBER_USER}` ? [{ id: "m1" }] : [];
    const wantsObject = (req.headers.get("Accept") ?? "").includes("vnd.pgrst.object");
    if (wantsObject) return rows.length === 1 ? json(rows[0]) : json({ code: "PGRST116", message: "no rows" }, 406);
    return json(rows);
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/rpc/set_holding_price") {
    if (refuse.has("set_holding_price")) return refusal("set_holding_price");
    const write = await req.json();
    priceWrites.push(write);
    feedHoldings = feedHoldings.map((h) => (h.id === write.p_holding_id ? { ...h, price_fetched_at: write.p_fetched_at } : h));
    return json(3672.5);
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/holdings") {
    if (req.method === "GET") {
      if (refuse.has("holdings GET")) return refusal("holdings GET");
      holdingFilters.push(url.searchParams.get("or"));
      const order = url.searchParams.get("order");
      holdingOrders.push(order);
      // As the database sorts: oldest first, a blank before any time.
      const column = (order ?? "").split(".")[0];
      const at = (h: Record<string, unknown>) => String(h[column] ?? "");
      const provider = url.searchParams.getAll("price_provider").find((f) => f.startsWith("eq.")); // the evening job's
      return json(feedHoldings.filter((h) => !provider || provider === `eq.${h.price_provider}`).sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)));
    }
    if (refuse.has("holdings PATCH")) return refusal("holdings PATCH");
    const patch = await req.json();
    const ids = (url.searchParams.get("id") ?? "").replace(/^(eq\.|in\.\()/, "").replace(/\)$/, "").split(",");
    feedHoldings = feedHoldings.map((h) => (ids.includes(String(h.id)) ? { ...h, ...patch } : h));
    if ("price_attempted_at" in patch) attemptMarks.push(ids);
    else holdingPatches.push(patch);
    return new Response(null, { status: 204 });
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/accounts") {
    if (req.method === "GET") {
      fdFilters.push(url.searchParams.get("or") ?? "");
      return json(fdAccounts);
    }
    const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "") || null;
    if (id === failFdUpdate) return json({ code: "57014", message: "canceling statement due to statement timeout" }, 500);
    fdPatches.push({ id, body: await req.json() });
    return new Response(null, { status: 204 });
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/rpc/dividend_symbols") {
    return dividendSymbols === null ? new Response(null, { status: 204 }) : json(dividendSymbols);
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/dividend_feed_state") {
    if (refuse.has("dividend_feed_state")) return refusal("dividend_feed_state");
    feedStateOrders.push(url.searchParams.get("order"));
    return json(url.searchParams.get("provider") === "eq.nse" ? nseFeedState : feedState);
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/rpc/record_nse_actions") {
    const body = await req.json();
    nseRecords.push(body);
    // The database records a failed answer as one, and says so.
    return json(body.p_result.ok ? nseRecorded : { ok: true, failed: true, listed: 0 });
  }
  if (url.hostname === "mcp.nseindia.in") {
    const { symbol } = (await req.json()).params.arguments;
    nseAsked.push(symbol);
    return json({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ symbol, count: 0, actions: [] }) }] } });
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/rpc/record_dividend_fetch") {
    dividendRecords.push(await req.json());
    return json({ ok: true, listed: 0, changed_past: 0 });
  }
  if (url.origin === SUPABASE_URL && url.pathname === "/rest/v1/rpc/earn_dividends") {
    earnCalls += 1;
    if (refuse.has("earn_dividends")) return refusal("earn_dividends");
    return json({ made: 0, updated: 0, removed: 0, flagged: 0, presumed: 0, superseded: 0 });
  }
  if (url.hostname === "www.alphavantage.co") {
    return json({ Information: "The demo key is for demo purposes only." });
  }
  // Unreachable, as Deno reports it: the error quotes the whole address,
  // query string and key included.
  if (url.hostname === "api.twelvedata.com") {
    throw new TypeError(`error sending request for url (${req.url}): client error (Connect): dns error`);
  }
  if (url.hostname === "query1.finance.yahoo.com") {
    return json({ chart: { result: [{ meta: { regularMarketPrice: 100, regularMarketChangePercent: 1.5, ...yahooMeta } }] } });
  }
  if (url.origin === SUPABASE_URL && url.pathname.startsWith("/rest/v1/")) {
    if (req.method === "GET") return json([]);
    const table = url.pathname.slice("/rest/v1/".length);
    if (refuse.has(table)) return refusal(table);
    return new Response(null, { status: 204 });
  }
  if (url.hostname === "open.er-api.com") return json({ rates: { INR: 24 } });
  return json({ message: `unmodelled request ${req.method} ${url}` }, 404);
}) as typeof fetch;

type Handler = (req: Request) => Promise<Response>;
let captured: Handler | undefined;
(Deno as unknown as { serve: unknown }).serve = (h: Handler) => {
  captured = h;
  return { finished: Promise.resolve(), shutdown: () => Promise.resolve() };
};

Deno.env.set("SUPABASE_URL", SUPABASE_URL);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role-test");
// price-refresh reads the price provider's key once, as it loads.
const TWELVEDATA_KEY = "td-test-key-0123";
Deno.env.set("TWELVEDATA_API_KEY", TWELVEDATA_KEY);

function registered(name: string): Handler {
  const handler = captured;
  captured = undefined;
  if (!handler) throw new Error(`${name} did not register a handler with Deno.serve`);
  return handler;
}
await import("../fd-accrual/index.ts");
const fdAccrual = registered("fd-accrual");
const priceModule = await import("../price-refresh/index.ts");
const priceRefresh = registered("price-refresh");
// The limits as deployed, before each test shortens them.
const PRICE_TIMING = { ...priceModule.timing };
const dividendModule = await import("../dividend-refresh/index.ts");
const dividendRefresh = registered("dividend-refresh");
const DIVIDEND_TIMING = { ...dividendModule.timing };
// Alpha Vantage calls are spaced twelve seconds apart; not in a test.
// (Its limits are set for each test, with price-refresh's.)
dividendModule.timing.sleep = () => Promise.resolve();

// A request as the cron job or the browser would send it: `token` goes in the
// Authorization header, `secret` in the scheduler header.
function call(handler: Handler, method: string, token: string | null, secret: string | null = null, body = "{}"): Promise<Response> {
  requests = [];
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (secret !== null) headers[SCHEDULER_SECRET_HEADER] = secret;
  return handler(new Request("http://edge.test/fn", { method, headers, body: method === "POST" ? body : undefined }));
}

function test(name: string, fn: () => Promise<void>): void {
  // The Supabase client keeps an auth refresh timer; not these tests' concern.
  Deno.test({
    name,
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
      vaultSecret = SCHEDULER_SECRET;
      feedHoldings = [];
      yahooMeta = {};
      holdingPatches = [];
      attemptMarks = [];
      priceWrites = [];
      holdingFilters = [];
      dividendSymbols = [];
      dividendRecords = [];
      earnCalls = 0;
      feedState = [];
      feedStateOrders = [];
      nseFeedState = [];
      nseAsked = [];
      nseRecords = [];
      nseRecorded = { ok: true, listed: 0 };
      fdAccounts = [];
      fdFilters = [];
      fdPatches = [];
      failFdUpdate = null;
      providerAnswer = {};
      refuse = new Set();
      holdingOrders = [];
      // A provider gets a twentieth of a second, and Twelve Data's pause
      // between batches is skipped: the limits, not their length, are tested.
      Object.assign(priceModule.timing, { requestMs: 50, budgetMs: 2_000, twelveDataPauseMs: 0 });
      Object.assign(dividendModule.timing, { requestMs: 50, budgetMs: 2_000, alphaVantageSpacingMs: 0 });
      Deno.env.delete("ALPHAVANTAGE_API_KEY");
      await fn();
    },
  });
}

const LOOKUP = "POST supabase.test/rest/v1/rpc/get_scheduler_secret";
// Secrets that are not the vault's: one character off at either end, one
// short, one long, a different case, and empty.
const WRONG_SECRETS = [
  "",
  "x" + SCHEDULER_SECRET.slice(1),
  SCHEDULER_SECRET.slice(0, -1) + "x",
  SCHEDULER_SECRET.slice(0, -1),
  SCHEDULER_SECRET + "0",
  SCHEDULER_SECRET.toUpperCase(),
];

test("fd-accrual runs for the daily job's scheduler secret", async () => {
  const res = await call(fdAccrual, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals(requests[0], LOOKUP);
  assert(requests.some((r) => r.includes("/rest/v1/accounts")), "it never looked for FDs");
  assert(!requests.some((r) => r.includes("/auth/v1/user")));
});

// The outside review, F-04: the accrual itself, not only who may run it.
// Every active FD and every PPF account is touched once (its trigger
// recomputes it against today), and one whose write fails is counted, not
// lost, while the rest go on.
test("fd-accrual touches every active FD and PPF account once, and counts one it could not", async () => {
  fdAccounts = [{ id: "fd1", scheme: null }, { id: "fd2", scheme: null }, { id: "fd3", scheme: null }, { id: "ppf1", scheme: "ppf" }];
  failFdUpdate = "fd2";
  const res = await call(fdAccrual, "POST", null, SCHEDULER_SECRET);
  // A run that left an FD behind failed, and says so (SHR-430).
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { touched: 3, failed: 1 });
  assertEquals(fdFilters, ["(and(type.eq.fd,fd_status.eq.active),scheme.eq.ppf)"]);
  assertEquals(fdPatches, [{ id: "fd1", body: { fd_status: "active" } }, { id: "fd3", body: { fd_status: "active" } }, { id: "ppf1", body: { scheme: "ppf" } }]);
});

test("fd-accrual succeeds when there is nothing to accrue", async () => {
  const res = await call(fdAccrual, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { touched: 0, failed: 0 });
});

test("fd-accrual refuses every caller without the secret, and touches nothing", async () => {
  // The legacy service-role JWT included: its claims are no longer read.
  for (const token of [null, SERVICE, ANON, MEMBER, STRANGER, "not-a-jwt"]) {
    const res = await call(fdAccrual, "POST", token);
    assertEquals(res.status, 403, String(token));
    assertEquals(requests, [], `${token} reached the database`);
    await res.body?.cancel();
  }
});

test("fd-accrual refuses a wrong scheduler secret after only looking the real one up", async () => {
  for (const secret of WRONG_SECRETS) {
    const res = await call(fdAccrual, "POST", SERVICE, secret);
    assertEquals(res.status, 403, JSON.stringify(secret));
    assertEquals(requests, [LOOKUP], `${JSON.stringify(secret)} went past the check`);
    await res.body?.cancel();
  }
});

test("fd-accrual fails closed when the vault has no usable secret", async () => {
  // Unset: an empty or "null" header must not match a missing secret.
  for (const [vault, presented] of [[null, ""], [null, "null"], ["error", SCHEDULER_SECRET], ["short", "short"]] as const) {
    vaultSecret = vault;
    const res = await call(fdAccrual, "POST", null, presented);
    assertEquals(res.status, 403, `${vault} / ${presented}`);
    assertEquals(requests, [LOOKUP]);
    await res.body?.cancel();
  }
});

test("price-refresh answers the browser's preflight without refreshing anything", async () => {
  const res = await call(priceRefresh, "OPTIONS", null);
  assertEquals(res.status, 204);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
  assert((res.headers.get("Access-Control-Allow-Headers") ?? "").includes("authorization"));
  assertEquals(requests, []);
});

test("price-refresh runs for the weekday job's scheduler secret without asking the Auth server", async () => {
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals(requests[0], LOOKUP);
  assert(!requests.some((r) => r.includes("/auth/v1/user")));
  assert(requests.some((r) => r.startsWith("GET open.er-api.com")), "it never fetched the rate");
  await res.body?.cancel();
});

test("price-refresh runs for a signed-in household member, and the browser may read the answer", async () => {
  const res = await call(priceRefresh, "POST", MEMBER);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
  const body = await res.json();
  assertEquals(body.fx.ok, true);
  assert(requests.some((r) => r.includes("/auth/v1/user")), "the token was not checked with the Auth server");
  assert(!requests.includes(LOOKUP), "a member's request looked up the scheduler secret");
});

test("price-refresh refuses no token, the old service-role token, the anonymous role, and a login that belongs to no household", async () => {
  for (const token of [null, SERVICE, ANON, STRANGER, "not-a-jwt"]) {
    const res = await call(priceRefresh, "POST", token);
    assertEquals(res.status, 403, String(token));
    assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert(!requests.some((r) => r.includes("open.er-api.com") || r.includes("fx_rates") || r.includes("holdings")), `${token} started a refresh`);
    await res.body?.cancel();
  }
});

test("price-refresh refuses a member who has signed in with the password alone", async () => {
  const res = await call(priceRefresh, "POST", MEMBER_PASSWORD_ONLY);
  assertEquals(res.status, 403);
  assert(!requests.some((r) => r.includes("open.er-api.com") || r.includes("fx_rates") || r.includes("holdings")), "a password-only session started a refresh");
  await res.body?.cancel();
});

test("price-refresh refuses a wrong scheduler secret, even beside a member's login", async () => {
  for (const secret of WRONG_SECRETS) {
    const res = await call(priceRefresh, "POST", MEMBER, secret);
    assertEquals(res.status, 403, JSON.stringify(secret));
    assertEquals(requests, [LOOKUP], `${JSON.stringify(secret)} went past the check`);
    await res.body?.cancel();
  }
});

test("price-refresh fails closed when the vault has no usable secret", async () => {
  for (const [vault, presented] of [[null, ""], [null, "null"], ["error", SCHEDULER_SECRET], ["short", "short"]] as const) {
    vaultSecret = vault;
    const res = await call(priceRefresh, "POST", null, presented);
    assertEquals(res.status, 403, `${vault} / ${presented}`);
    assertEquals(requests, [LOOKUP]);
    await res.body?.cancel();
  }
});

test("price-refresh does nothing for a GET", async () => {
  const res = await call(priceRefresh, "GET", null, SCHEDULER_SECRET);
  assertEquals(res.status, 405);
  assertEquals(requests, []);
  await res.body?.cancel();
});

const RELIANCE = { id: "h1", currency: "INR", quantity: "10", price_symbol: "RELIANCE.NS", price_provider: "yahoo", price_fetch_fail_count: 0 };

test("price-refresh dates a price by the exchange's quote, and records when it fetched it", async () => {
  feedHoldings = [RELIANCE];
  const quoted = Date.parse("2026-10-09T10:00:00Z");
  yahooMeta = { regularMarketTime: quoted / 1000 };
  const before = Date.now();
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  // The value is worked in the database from the units at that moment
  // (set_holding_price), so the run sends the price and its times only.
  const [write] = priceWrites;
  assertEquals(write.p_holding_id, "h1");
  assertEquals(write.p_price, 100);
  assertEquals(write.p_quoted_at, "2026-10-09T10:00:00.000Z");
  assert(Date.parse(String(write.p_fetched_at)) >= before, "the fetch time is not this run's time");
  assertEquals(holdingPatches.filter((p) => "current_price" in p || "value_aed" in p), []);
});

test("price-refresh leaves priced_at alone when the provider gives no quote time", async () => {
  feedHoldings = [RELIANCE];
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  const [write] = priceWrites;
  assertEquals(write.p_price, 100);
  assertEquals(write.p_quoted_at, null, "a price with no quote time was dated now");
  assert(typeof write.p_fetched_at === "string");
});

// The provider's key travels in the request's address, and a network error
// quotes the address; the error is saved on the holding and shown on Wealth,
// so the key is blanked before it is saved (SHR-412).
test("price-refresh saves a failed lookup's error without the provider's key", async () => {
  feedHoldings = [{ id: "h2", currency: "USD", quantity: "5", price_symbol: "AAPL", price_provider: "twelvedata", price_fetch_fail_count: 2 }];
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  const [patch] = holdingPatches;
  const saved = String(patch?.price_fetch_error);
  assert(!saved.includes(TWELVEDATA_KEY), `the key was saved: ${saved}`);
  assert(saved.includes("apikey=***") && saved.includes("dns error"), `the diagnostic was lost: ${saved}`);
  assertEquals(patch.price_fetch_fail_count, 3);
});

// A holding sold to zero is closed and needs no price (SHR-367).
// Only a holding its trades sold to zero is closed. One without trades whose
// units were set to zero by hand is still priced, so its value falls to zero
// rather than keeping the last one.
test("price-refresh skips only holdings their trades have closed", async () => {
  feedHoldings = [RELIANCE];
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  await res.body?.cancel();
  assertEquals(holdingFilters, ["(quantity.is.null,quantity.gt.0,trades_version.lte.0)"]);
});

// SHR-430: a provider can answer with no price at all, an empty one or a
// zero. None of them is a price: each is a failed lookup, and nothing is
// written over the stored price or its history.
const feedHolding = (id: string, provider: string, symbol: string, currency = "USD") =>
  ({ id, currency, quantity: "5", price_symbol: symbol, price_provider: provider, price_fetch_fail_count: 1 });

test("price-refresh treats a missing, blank or zero price as a failed lookup, for every provider", async () => {
  const cases: [string, Record<string, unknown>[], (blank: unknown) => void][] = [
    ["Twelve Data, one symbol", [feedHolding("t1", "twelvedata", "AAA")], (blank) => {
      providerAnswer["api.twelvedata.com"] = () => json({ symbol: "AAA", close: blank, percent_change: "1.0", timestamp: 1_790_000_000 });
    }],
    ["Twelve Data, a batch", [feedHolding("t1", "twelvedata", "AAA"), feedHolding("t2", "twelvedata", "BBB")], (blank) => {
      providerAnswer["api.twelvedata.com"] = () => json({ AAA: { symbol: "AAA", close: blank }, BBB: { symbol: "BBB", close: blank } });
    }],
    ["CoinGecko", [feedHolding("c1", "coingecko", "coin-a")], (blank) => {
      providerAnswer["api.coingecko.com"] = () => json({ "coin-a": { usd: blank, last_updated_at: 1_790_000_000 } });
    }],
    ["MFAPI", [feedHolding("m1", "mfapi", "100001", "INR")], (blank) => {
      providerAnswer["api.mfapi.in"] = () => json({ data: [{ date: "01-12-2026", nav: blank }, { date: "30-11-2026", nav: "10.0" }] });
    }],
    ["Yahoo", [feedHolding("y1", "yahoo", "AAA.NS", "INR")], (blank) => {
      yahooMeta = { regularMarketPrice: blank };
    }],
  ];
  for (const [provider, holdings, answer] of cases) {
    for (const blank of [null, "", 0]) {
      const label = `${provider}, ${JSON.stringify(blank)}`;
      feedHoldings = holdings;
      holdingPatches = [];
      priceWrites = [];
      answer(blank);
      const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
      assertEquals(res.status, 200, label);
      const body = await res.json();
      assertEquals(priceWrites, [], `${label}: a blank price was written`);
      assertEquals(holdingPatches.length, holdings.length, label);
      for (const patch of holdingPatches) {
        assert(typeof patch.price_fetch_error === "string" && patch.price_fetch_error !== "", `${label}: no error saved`);
        assertEquals(patch.price_fetch_fail_count, 2, label);
      }
      assertEquals([body.holdings.updated, body.holdings.failed], [0, holdings.length], label);
    }
  }
});

test("price-refresh gives up on a provider that doesn't answer, and says so", async () => {
  feedHoldings = [RELIANCE];
  providerAnswer["query1.finance.yahoo.com"] = (req) => stall(req, "body");
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(priceWrites, []);
  assertEquals(holdingPatches.map((p) => p.price_fetch_error), ["No answer within 0.05 s"]);
  assertEquals(body.holdings.failed, 1);
});

test("price-refresh gives up on the exchange rate when it doesn't answer, and still prices the holdings", async () => {
  feedHoldings = [RELIANCE];
  providerAnswer["open.er-api.com"] = (req) => stall(req);
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.fx.ok, false);
  assertEquals(body.fx.error, "No answer within 0.05 s");
  assertEquals(body.fx.lastRateInUse, true);
  assertEquals(priceWrites.length, 1, "the holdings were not priced");
});

// A run has a fixed time (SHR-430). What it doesn't reach is left as it was,
// and the next run starts with it: the holdings tried longest ago go first.
// The nightly job stops waiting at 120 s (the cron's timeout_milliseconds),
// and the run's writes come after its last request: the budget leaves them
// twenty seconds, so the job's own record holds the answer.
test("price-refresh answers inside the nightly job's 120-second wait, with time for its writes", () => {
  assert(PRICE_TIMING.budgetMs + 20_000 <= 120_000, `budget ${PRICE_TIMING.budgetMs} ms`);
  return Promise.resolve();
});

test("price-refresh reads the holdings tried longest ago first", async () => {
  feedHoldings = [RELIANCE];
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  await res.body?.cancel();
  assertEquals(holdingOrders, ["price_attempted_at.asc.nullsfirst"]);
});

// SHR-482: the evening run is for the Indian close. Twelve Data's allowance is
// the US run's, so nothing else is asked, written or marked as tried.
test("price-refresh asks only Yahoo when the evening job says so, after the rate", async () => {
  feedHoldings = [feedHolding("y1", "yahoo", "AAA.NS", "INR"), feedHolding("t1", "twelvedata", "BBB", "USD"), feedHolding("c1", "coingecko", "coin-a", "USD")];
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET, '{"only":"yahoo"}');
  const body = await res.json();
  assertEquals([body.fx.ok, body.holdings.updated, body.holdings.failed, body.holdings.notReached], [true, 1, 0, []]);
  assertEquals(priceWrites.map((w) => w.p_holding_id), ["y1"]);
  assertEquals(attemptMarks, [["y1"]]);
  assert(!requests.some((r) => r.includes("twelvedata") || r.includes("coingecko")), "another provider was asked");
});

test("price-refresh refreshes everything for any other body", async () => {
  for (const sent of ["{}", "", "null", '{"only":"nse"}']) {
    feedHoldings = [feedHolding("y1", "yahoo", "AAA.NS", "INR"), feedHolding("t1", "twelvedata", "BBB", "USD")];
    const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET, sent);
    await res.body?.cancel();
    assert(requests.some((r) => r.includes("twelvedata")) && requests.some((r) => r.includes("yahoo")), `${sent} left a provider out`);
  }
});

test("price-refresh leaves the holdings it has no time for, and says which", async () => {
  feedHoldings = [feedHolding("y1", "yahoo", "AAA.NS", "INR"), feedHolding("y2", "yahoo", "BBB.NS", "INR")];
  // Time for one request, not two, with room for a slow machine.
  Object.assign(priceModule.timing, { requestMs: 200, budgetMs: 300 });
  providerAnswer["query1.finance.yahoo.com"] = (req) => stall(req);
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.holdings.notReached, ["y2"]);
  assertEquals(holdingPatches.length, 1, "the holding not reached was marked failed");
  assertEquals(priceWrites, []);
  assertEquals(requests.filter((r) => r.includes("yahoo")).length, 1);
});

// SHR-475: with a provider down, the holdings that failed kept their place
// ahead of the ones the run skipped, which could wait until it recovered.
test("price-refresh starts with the holdings the last run skipped, before those it tried", async () => {
  const last = (day: string) => ({ price_fetched_at: `${day}T00:00:00.000Z`, price_attempted_at: `${day}T00:00:00.000Z` });
  feedHoldings = [
    { ...feedHolding("answers", "yahoo", "AAA.NS", "INR"), ...last("2026-12-01") },
    { ...feedHolding("stalls", "yahoo", "BBB.NS", "INR"), ...last("2026-12-02") },
    { ...feedHolding("skipped", "yahoo", "CCC.NS", "INR"), ...last("2026-12-03") },
  ];
  // Time for one stalled request, not two, with room for a slow machine.
  Object.assign(priceModule.timing, { requestMs: 200, budgetMs: 300 });
  const asked: string[] = [];
  providerAnswer["query1.finance.yahoo.com"] = (req, url) => {
    const symbol = decodeURIComponent(url.pathname.split("/").pop()!);
    asked.push(symbol);
    return symbol === "BBB.NS" ? stall(req) : json({ chart: { result: [{ meta: { regularMarketPrice: 100 } }] } });
  };
  const first = await (await call(priceRefresh, "POST", null, SCHEDULER_SECRET)).json();
  assertEquals([first.holdings.updated, first.holdings.failed, first.holdings.notReached], [1, 1, ["skipped"]]);
  assertEquals(asked, ["AAA.NS", "BBB.NS"]);

  asked.length = 0;
  const second = await (await call(priceRefresh, "POST", null, SCHEDULER_SECRET)).json();
  assertEquals(asked[0], "CCC.NS", "the skipped holding didn't go first");
  assertEquals(second.holdings.notReached, []);
  assertEquals(attemptMarks, [["answers", "stalls"], ["skipped", "answers", "stalls"]]);
});

test("price-refresh logs a refused mark, and still saves the prices", async () => {
  feedHoldings = [RELIANCE];
  refuse.add("holdings PATCH");
  const logged: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args.join(" "));
  try {
    const body = await (await call(priceRefresh, "POST", null, SCHEDULER_SECRET)).json();
    assertEquals([body.holdings.updated, body.holdings.failed], [1, 0]);
  } finally {
    console.error = original;
  }
  assertEquals(logged, ["Marking the holdings tried failed: refused holdings PATCH"]);
});

// Twelve Data's answer for every symbol asked, at 10: one symbol comes back as
// its own object, several keyed by symbol.
function twelveDataQuotes(_req: Request, url: URL): Response {
  const symbols = (url.searchParams.get("symbol") ?? "").split(",");
  const quote = (symbol: string) => ({ symbol, close: "10" });
  return json(symbols.length === 1 ? quote(symbols[0]) : Object.fromEntries(symbols.map((s) => [s, quote(s)])));
}

test("price-refresh leaves a Twelve Data batch it has no time to wait for", async () => {
  feedHoldings = Array.from({ length: 9 }, (_, i) => feedHolding(`t${i}`, "twelvedata", `S${i}`));
  Object.assign(priceModule.timing, { budgetMs: 1_500, twelveDataPauseMs: 2_000 });
  providerAnswer["api.twelvedata.com"] = twelveDataQuotes;
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals(priceWrites.length, 8);
  assertEquals(body.holdings.notReached, ["t8"]);
  assertEquals(requests.filter((r) => r.includes("twelvedata")).length, 1);
});

test("price-refresh doesn't keep the other providers waiting through Twelve Data's pause", async () => {
  feedHoldings = [...Array.from({ length: 9 }, (_, i) => feedHolding(`t${i}`, "twelvedata", `S${i}`)), RELIANCE];
  priceModule.timing.twelveDataPauseMs = 200;
  providerAnswer["api.twelvedata.com"] = twelveDataQuotes;
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals(body.holdings.updated, 10);
  const yahoo = requests.findIndex((r) => r.includes("yahoo"));
  const secondBatch = requests.map((r, i) => (r.includes("twelvedata") ? i : -1)).filter((i) => i >= 0)[1];
  assert(yahoo < secondBatch, "Yahoo waited for Twelve Data's pause");
});

// Only a price the database saved counts as updated (SHR-430).
test("price-refresh counts a refused price write as failed, and names the holding", async () => {
  feedHoldings = [RELIANCE];
  refuse.add("set_holding_price");
  let res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  let body = await res.json();
  assertEquals([body.holdings.updated, body.holdings.failed, body.holdings.notSaved], [0, 1, ["h1"]]);
  assertEquals(holdingPatches.length, 1);
  assert(String(holdingPatches[0].price_fetch_error).includes("wasn't saved: refused set_holding_price"), String(holdingPatches[0].price_fetch_error));
  // The error can't be saved on the holding either: still failed, still named.
  refuse.add("holdings PATCH");
  res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  body = await res.json();
  assertEquals([body.holdings.updated, body.holdings.failed, body.holdings.notSaved], [0, 1, ["h1"]]);
});

test("price-refresh says when it couldn't read the holdings", async () => {
  feedHoldings = [RELIANCE];
  refuse.add("holdings GET");
  const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals(body.holdings.ok, false);
  assertEquals(body.holdings.error, "refused holdings GET");
});

test("price-refresh reports a refused rate write, and still makes the others", async () => {
  for (const table of ["fx_rates", "fx_rate_history", "households"]) {
    refuse = new Set([table]);
    const res = await call(priceRefresh, "POST", null, SCHEDULER_SECRET);
    const body = await res.json();
    assertEquals(body.fx.ok, false, table);
    assert(String(body.fx.error).includes(`refused ${table}`), `${table}: ${body.fx.error}`);
    assertEquals(body.fx.rate, 24, table);
    // Holdings are valued from the households' rate alone.
    assertEquals(body.fx.lastRateInUse, table === "households", table);
    for (const write of ["POST supabase.test/rest/v1/fx_rates", "POST supabase.test/rest/v1/fx_rate_history", "PATCH supabase.test/rest/v1/households"]) {
      assert(requests.includes(write), `${table} refused: ${write} was not attempted`);
    }
  }
});

// dividend-refresh (SHR-366): the nightly dividend run.

const followed = (symbol: string, provider: "yahoo" | "alphavantage") => ({
  symbol, provider, held: true, dividends_last_success_at: null, splits_last_success_at: null,
  ex_passed_since_success: false, needs_splits: false,
});

test("dividend-refresh refuses every caller without the secret, and touches nothing", async () => {
  for (const token of [null, SERVICE, MEMBER]) {
    const res = await call(dividendRefresh, "POST", token);
    assertEquals(res.status, 403, String(token));
    assertEquals(requests, [], `${token} reached the database`);
    await res.body?.cancel();
  }
});

test("dividend-refresh runs for the nightly job's secret: the shares it follows, then earning", async () => {
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals(requests, [LOOKUP, "POST supabase.test/rest/v1/rpc/dividend_symbols", "GET supabase.test/rest/v1/dividend_feed_state", "POST supabase.test/rest/v1/rpc/earn_dividends"]);
  assertEquals(earnCalls, 1);
  await res.body?.cancel();
});

test("dividend-refresh records an Indian share's splits before its dividends", async () => {
  dividendSymbols = [followed("ABC.NS", "yahoo")];
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals(dividendRecords.map((r) => [r.p_symbol, r.p_provider, r.p_kind]), [["ABC.NS", "yahoo", "splits"], ["ABC.NS", "yahoo", "dividends"]]);
  await res.body?.cancel();
});

test("dividend-refresh reads an empty answer for the shares it follows as none, not a crash", async () => {
  dividendSymbols = null;
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals(earnCalls, 1);
  await res.body?.cancel();
});

// SHR-430: a failed earning is a failed run, not a note in a success.
test("dividend-refresh returns an error status when earning the dividends fails", async () => {
  refuse.add("earn_dividends");
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.earned, { error: "refused earn_dividends" });
});

test("dividend-refresh gives up on a source that doesn't answer, and still earns", async () => {
  dividendSymbols = [followed("ABC.NS", "yahoo")];
  providerAnswer["query1.finance.yahoo.com"] = (req) => stall(req, "body");
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.failures, 1);
  assertEquals(dividendRecords.map((r) => (r.p_result as { error?: string }).error), ["No answer within 0.05 s", "No answer within 0.05 s"]);
  assertEquals(earnCalls, 1);
});

// The run has a fixed time too (SHR-454): Supabase stops the function at
// 150 s and the nightly job stops waiting at 120, and earning comes last.
test("dividend-refresh leaves time to earn, and for all of Alpha Vantage's calls", () => {
  assert(DIVIDEND_TIMING.budgetMs + 20_000 <= 120_000, `budget ${DIVIDEND_TIMING.budgetMs} ms`);
  assert(4 * DIVIDEND_TIMING.alphaVantageSpacingMs + DIVIDEND_TIMING.requestMs <= DIVIDEND_TIMING.budgetMs, "the fifth call would not be made");
  return Promise.resolve();
});

test("dividend-refresh stops asking when many sources stall, and still earns", async () => {
  dividendSymbols = Array.from({ length: 25 }, (_, i) => followed(`S${i}.NS`, "yahoo"));
  // Time for one request, not two, with room for a slow machine.
  Object.assign(dividendModule.timing, { requestMs: 200, budgetMs: 300 });
  providerAnswer["query1.finance.yahoo.com"] = (req) => stall(req);
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals([body.yahoo, body.failures, body.skipped], [1, 1, 24]);
  assertEquals(requests.filter((r) => r.includes("yahoo")).length, 1);
  // A share it skipped was not tried: no failure is recorded for it.
  assertEquals([...new Set(dividendRecords.map((r) => r.p_symbol))], ["S0.NS"]);
  assertEquals(earnCalls, 1);
});

test("dividend-refresh reads the shares tried longest ago first, so ones it skipped lead the next night", async () => {
  dividendSymbols = ["A.NS", "B.NS", "C.NS", "D.NS"].map((s) => followed(s, "yahoo"));
  // A and B were tried last night and failed, C was skipped, D is new.
  feedState = ["C.NS", "A.NS", "B.NS"].map((symbol) => ({ symbol }));
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  await res.body?.cancel();
  assertEquals(dividendRecords.filter((r) => r.p_kind === "dividends").map((r) => r.p_symbol), ["D.NS", "C.NS", "A.NS", "B.NS"]);
  // Once for Yahoo and once for NSE.
  assertEquals(feedStateOrders, ["last_attempt_at.asc.nullsfirst", "last_attempt_at.asc.nullsfirst"]);
});

// NSE beside Yahoo for Indian shares (SHR-478).
test("dividend-refresh asks NSE about its Indian shares, and records each under Rokda's symbol", async () => {
  dividendSymbols = [followed("ABC.NS", "yahoo"), followed("A&B.NS", "yahoo"), followed("ELSE.BO", "yahoo"), followed("XYZ", "alphavantage")];
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals(nseAsked, ["ABC", "A%26B"]);
  assertEquals(nseRecords, ["ABC.NS", "A&B.NS"].map((p_symbol) => ({ p_symbol, p_result: { ok: true, dividends: [], splits: [], unread: 0 } })));
  assertEquals([body.nse, body.nse_failures, body.nse_skipped, body.nse_unread], [2, 0, 0, 0]);
});

test("dividend-refresh hands on what NSE lists, and counts what it couldn't read", async () => {
  dividendSymbols = [followed("ABC.NS", "yahoo")];
  const actions = [
    { exDate: "2026-12-30", actionType: "DIVIDEND", purpose: "Interim Dividend - Rs 3 Per Share", adjustmentFactor: 1 },
    { exDate: "2026-06-10", actionType: "BONUS", purpose: "Bonus 1:1", adjustmentFactor: 0.5 },
    { exDate: "2022-03-09", actionType: "DIVIDEND", purpose: "Interim Dividend", adjustmentFactor: 1 },
  ];
  providerAnswer["mcp.nseindia.in"] = () => json({ result: { content: [{ type: "text", text: JSON.stringify({ symbol: "ABC", count: 3, actions }) }] } });
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals((await res.json()).nse_unread, 1);
  assertEquals(nseRecords[0].p_result, {
    ok: true, dividends: [{ ex_date: "2026-12-30", amount: 3, special: 0 }], splits: [{ effective_date: "2026-06-10", ratio: 2 }], unread: 1,
  });
});

test("dividend-refresh does everything else as before when NSE is down", async () => {
  const down: [string, (req: Request) => Response | Promise<Response>, string][] = [
    ["silent", (req) => stall(req), "No answer within 0.05 s"],
    ["refusing", () => new Response("Service Unavailable", { status: 503 }), "HTTP 503"],
    ["answering a page", () => new Response("<html></html>", { status: 200 }), "no answer in the response"],
  ];
  for (const [how, answer, error] of down) {
    dividendSymbols = [followed("ABC.NS", "yahoo")];
    dividendRecords = [];
    nseRecords = [];
    earnCalls = 0;
    providerAnswer["mcp.nseindia.in"] = answer;
    const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
    const body = await res.json();
    assertEquals([res.status, body.failures, body.nse_failures], [200, 0, 1], how);
    assertEquals(nseRecords, [{ p_symbol: "ABC.NS", p_result: { ok: false, error } }], how);
    assertEquals(dividendRecords.map((r) => [r.p_kind, (r.p_result as { ok: boolean }).ok]), [["splits", true], ["dividends", true]], how);
    assertEquals(earnCalls, 1, how);
  }
});

test("dividend-refresh counts an answer of NSE's the database didn't believe as failed", async () => {
  dividendSymbols = [followed("ABC.NS", "yahoo")];
  nseRecorded = { ok: true, failed: true, listed: 0 };
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals([body.failures, body.nse_failures], [0, 1]);
});

test("dividend-refresh holds up no one else while NSE stalls, and stops in time", async () => {
  dividendSymbols = ["A.NS", "B.NS"].map((s) => followed(s, "yahoo"));
  Object.assign(dividendModule.timing, { requestMs: 200, budgetMs: 300 });
  providerAnswer["mcp.nseindia.in"] = (req) => stall(req);
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals([body.yahoo, body.skipped, body.nse, body.nse_skipped], [2, 0, 1, 1]);
  assertEquals(earnCalls, 1);
});

test("dividend-refresh asks NSE first about the share it was asked longest ago", async () => {
  dividendSymbols = ["A.NS", "B.NS"].map((s) => followed(s, "yahoo"));
  feedState = ["A.NS", "B.NS"].map((symbol) => ({ symbol }));
  nseFeedState = ["B.NS", "A.NS"].map((symbol) => ({ symbol }));
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  await res.body?.cancel();
  assertEquals(nseAsked, ["B", "A"]);
  assertEquals(dividendRecords.filter((r) => r.p_kind === "dividends").map((r) => r.p_symbol), ["A.NS", "B.NS"]);
});

test("dividend-refresh still reads every share when it can't tell which were tried longest ago", async () => {
  dividendSymbols = ["A.NS", "B.NS"].map((s) => followed(s, "yahoo"));
  refuse.add("dividend_feed_state");
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assertEquals((await res.json()).yahoo, 2);
  assertEquals(earnCalls, 1);
});

test("dividend-refresh reads Alpha Vantage even when Yahoo stalls for the whole run", async () => {
  dividendSymbols = [followed("A.NS", "yahoo"), followed("B.NS", "yahoo"), followed("XYZ", "alphavantage")];
  Object.assign(dividendModule.timing, { requestMs: 200, budgetMs: 300 });
  Deno.env.set("ALPHAVANTAGE_API_KEY", "test-key");
  providerAnswer["query1.finance.yahoo.com"] = (req) => stall(req);
  const res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  const body = await res.json();
  assertEquals([body.yahoo, body.alphavantage, body.skipped], [1, 2, 1]);
  assertEquals(earnCalls, 1);
});

test("dividend-refresh calls Alpha Vantage only with a key, and records its note as a failure", async () => {
  dividendSymbols = [followed("XYZ", "alphavantage")];
  let res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assert(!requests.some((r) => r.includes("alphavantage")), "Alpha Vantage was called without a key");
  await res.body?.cancel();

  Deno.env.set("ALPHAVANTAGE_API_KEY", "test-key");
  res = await call(dividendRefresh, "POST", null, SCHEDULER_SECRET);
  assertEquals(res.status, 200);
  assert(requests.some((r) => r.includes("www.alphavantage.co")), "Alpha Vantage was not called with a key");
  const recorded = dividendRecords.find((r) => r.p_provider === "alphavantage");
  assertEquals((recorded?.p_result as { ok?: boolean })?.ok, false);
  await res.body?.cancel();
});
