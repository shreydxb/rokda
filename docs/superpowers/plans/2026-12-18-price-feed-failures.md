# Price refresh and nightly jobs: say what failed, and finish in time — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The price feed and the two nightly jobs report every failure as a failure, never write a blank price, and answer within a fixed time.

**Architecture:** Changes stay in the three Edge Functions and the Investments screen. A shared `providerFetch` puts a deadline on each request. `price-refresh` adds a run budget, and orders holdings so a run that runs out of time is resumed by the next. Tests drive the real handlers over the existing fake network.

**Tech Stack:** Deno Edge Functions (supabase-js), React + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-price-feed-failures-design.md`

## Global Constraints

- Provider request limit: 10 s (`requestMs: 10_000`). Run budget: 120 s (`budgetMs: 120_000`). Browser wait: 150 s (`invoke(..., { timeout: 150_000 })`).
- Timeout message: `No answer within ${ms / 1000} s`.
- Blank-price message: `No price in response` (Yahoo, Twelve Data), `No NAV in response` (MFAPI), `Coin not found` (CoinGecko).
- No migration. Fixture names stay generic. No household figures anywhere.
- Deno: `/tmp/claude-0/s/478465744027/scratchpad/deno/node_modules/.bin/deno`. Delete `supabase/functions/deno.lock` afterwards, and restore the root `deno.lock` if Deno changes it (SHR-444).

## Review Focus

1. Twelve Data with one symbol answers a bare object, not one keyed by symbol. The blank-price check must hold there too. Test: a single-symbol Twelve Data answer with `close: null` fails.
2. A provider that sends its headers and then stalls on the body must still time out: the signal covers `res.json()`. Test: a stalled Yahoo answer (the fake honours the signal).
3. A holding not reached keeps its fail count and error untouched. Test: no patch and no write for it.
4. The screen gets an older answer with no `holdings` field (the existing mocks). Test: the existing refresh tests still pass unchanged.
5. A refused price write whose error save is refused too still counts as failed and is listed. Test: `set_holding_price` and the holdings PATCH both refused.

---

### Task 1: providerFetch, blank prices, and timeouts in price-refresh

**Files:**
- Create: `supabase/functions/_shared/providerFetch.ts`
- Modify: `supabase/functions/price-refresh/index.ts`
- Test: `supabase/functions/_shared/scheduledCallers.test.ts`

**Interfaces:**
- Produces: `providerFetch(url: string, init?: RequestInit, ms = 10_000): Promise<Response>`. It passes `signal: AbortSignal.timeout(ms)`, and turns a `TimeoutError` into `Error("No answer within N s")`.
- Produces in `price-refresh/index.ts`: `export const timing = { requestMs: 10_000, budgetMs: 120_000, twelveDataPauseMs: 61_000, sleep }`, and `quotedPrice(v: unknown): number | null`, which returns a positive finite number from a number or a numeric string, and null otherwise.

- [ ] **Step 1: Write the failing tests.**
  - Make the fake network's provider answers settable per test, through a `providerAnswer` map keyed by hostname that falls back to today's answers.
  - Have a "stall" answer return a promise that rejects only when `req.signal` aborts.
  - In the per-test reset, set `timing.requestMs = 50`, `budgetMs = 2_000` and `twelveDataPauseMs = 0`.
  - The tests:
  - `price-refresh treats a missing, blank or zero price as a failed lookup, for every provider`. Run each provider with each of `null`, `""` and `0`: Twelve Data single (`close`), Twelve Data batch of two, CoinGecko (`usd`), MFAPI (`data[0].nav`), Yahoo (`regularMarketPrice`). Assert no `priceWrites`, a holdings patch with `price_fetch_error` and `price_fetch_fail_count` one higher, and the answer's `holdings.failed === n` and `holdings.updated === 0`.
  - `price-refresh gives up on a provider that doesn't answer`. Yahoo stalls. Assert the holding's saved error is `No answer within 0.05 s` and the answer arrives.
  - `price-refresh fetches the rate with a time limit`. open.er-api stalls. Assert `fx.ok === false` with the timeout error, and the holdings are still priced.

- [ ] **Step 2: Run the tests and watch them fail.**
  Run (from `supabase/functions`): `deno test --node-modules-dir=none --allow-env --allow-read --allow-net=api.telegram.org,openrouter.ai,supabase.test _shared/scheduledCallers.test.ts`
  Expected: the three new tests FAIL. Zero prices are written, and the stall test hangs until the test runner's own limit.

- [ ] **Step 3: Implement.**
  - Write `providerFetch`.
  - Use `quotedPrice` in all four readers.
  - Send every provider and rate request, including `backfillFxHistory`, through `providerFetch(url, init, timing.requestMs)`.
  - Replace the old `sleep` with `timing.sleep(timing.twelveDataPauseMs)`.

- [ ] **Step 4: Run the tests and watch them pass.** Same command. Expected: all PASS.

- [ ] **Step 5: Commit.** `Price feed: a blank or zero price is a failed lookup, and every provider request has a time limit`

### Task 2: Run budget, resume order, and only saved writes counted

**Files:**
- Modify: `supabase/functions/price-refresh/index.ts`
- Test: `supabase/functions/_shared/scheduledCallers.test.ts`

**Interfaces:**
- Consumes: `timing` and `providerFetch` from Task 1.
- Produces: the answer's `holdings: { ok: boolean, error?: string, updated: number, failed: number, notSaved: string[], notReached: string[], historyCaptured: number }`. On any refused rate write, `fx` is `{ ok: false, rate, error }`.

- [ ] **Step 1: Write the failing tests.**
  - Add fake-network switches for refusing `set_holding_price`, the holdings PATCH, the holdings GET, and each of `fx_rates`, `fx_rate_history` and `households`. Each refusal is a 500 with a PostgREST error body.
  - The tests:
  - `price-refresh reads the holdings fetched longest ago first`: the GET's `order` param equals `price_fetched_at.asc.nullsfirst`.
  - `price-refresh leaves the holdings it has no time for, and says which`. Two Yahoo holdings: the first stalls, and `budgetMs` is set to `requestMs * 1.5`. Assert `notReached` holds the second id, there is no patch and no write for it, and the answer arrives.
  - `price-refresh fetches each provider alongside the others`. Twelve Data with nine symbols (two batches), with `twelveDataPauseMs` set to 1_000 and `budgetMs` to 1_500. Assert Yahoo's holding is still priced, and the second batch's holdings are in `notReached`.
  - `price-refresh counts a refused price write as failed, and names it`. `set_holding_price` is refused. Assert `updated === 0`, `failed === 1`, `notSaved` holds the id, and the patch's `price_fetch_error` mentions that it wasn't saved. Then refuse the PATCH too: the result is the same.
  - `price-refresh says when it couldn't read the holdings`. The GET is refused. Assert `holdings.ok === false` and `holdings.error` is the database's message.
  - `price-refresh reports a refused rate write`. Refuse each of the three writes in turn. Assert `fx.ok === false`, an error naming that write, and that the other two writes were still attempted.

- [ ] **Step 2: Run the tests and watch them fail.** Same command. Expected: the new tests FAIL.

- [ ] **Step 3: Implement.**
  - The deadline is `Date.now() + timing.budgetMs`, taken as the request arrives, and is passed to `refreshHoldings(deadline)`.
  - Add `.order("price_fetched_at", { ascending: true, nullsFirst: true })` to the holdings read.
  - The provider groups run under `Promise.all`, and each group's requests stay in order.
  - A request starts only when `deadline - Date.now() >= timing.requestMs`. A Twelve Data batch after the first needs `twelveDataPauseMs + requestMs` left before its pause.
  - A holding with no result goes into `notReached`.
  - `updated++` happens only after an error-free RPC.
  - A refused RPC counts as failed, goes into `notSaved`, and saves `Price came in but wasn't saved: <message>` on the holding, as far as the database allows.
  - In `refreshFx`, check each write's `error`.

- [ ] **Step 4: Run the tests and watch them pass.** Same command. Expected: all PASS.

- [ ] **Step 5: Commit.** `Price feed: only saved prices count, a run keeps to its time budget, and the next starts with what it missed`

### Task 3: Nightly jobs return an error status

**Files:**
- Modify: `supabase/functions/dividend-refresh/index.ts`, `supabase/functions/fd-accrual/index.ts`
- Test: `supabase/functions/_shared/scheduledCallers.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - Change the existing `fd-accrual touches every active FD…` test to expect status 500, with the body `{ touched: 3, failed: 1 }`.
  - Add `fd-accrual succeeds when nothing is due`: no accounts gives 200 and `{ touched: 0, failed: 0 }`.
  - Add `dividend-refresh returns an error status when earn_dividends fails`, using a switch that refuses `earn_dividends`: status 500, and `body.earned.error` is set.
  - Add `dividend-refresh gives up on a source that doesn't answer`: a Yahoo stall is recorded as a failure, and `earn_dividends` is still called. Export `timing.requestMs` from dividend-refresh and set it to 50 in the reset.

- [ ] **Step 2: Run the tests and watch them fail.** Same command. Expected: the new and changed tests FAIL.

- [ ] **Step 3: Implement.** The status is 500 when `earnError` is set (dividend-refresh), and 500 when `failed > 0` (fd-accrual). `fetchJson` uses `providerFetch(url, init, timing.requestMs)`.

- [ ] **Step 4: Run the tests and watch them pass.** Same command. Then run the full bot check list from AGENTS.md. Expected: all PASS.

- [ ] **Step 5: Commit.** `Nightly jobs: a failed dividend earning or accrual returns an error status`

### Task 4: Investments names what wasn't saved or reached, and stops waiting

**Files:**
- Modify: `src/screens/wealth/Investments.jsx`
- Test: `src/screens/wealth/Investments.test.jsx`

**Interfaces:**
- Consumes: the answer shape from Task 2.

- [ ] **Step 1: Write the failing tests** (in `describe('Investments: the findings left for later')`, or in a new `describe('Investments: a refresh says what failed')`):
  - `asks the price feed to answer within 150 seconds`: invoke was called with `('price-refresh', { timeout: 150000 })`.
  - `says the holdings couldn't be read as a failed refresh`. The answer is `{ holdings: { ok: false, error: 'permission denied' } }`. Assert the banner text contains `Couldn’t refresh prices: permission denied.`
  - `names the prices that came in but weren't saved`. The answer is `notSaved: [AAPL.id]`. Assert the banner contains `AAPL came in but wasn’t saved, so its last saved price is shown.`
  - `names the holdings a refresh didn't reach`. The answer is `notReached: [VWRA.id, AAPL.id]`. Assert the banner contains `VWRA and AAPL weren’t reached in time; the next refresh starts with them.`

- [ ] **Step 2: Run the tests and watch them fail.** `npx vitest run src/screens/wealth/Investments.test.jsx`. Expected: the 4 new tests FAIL.

- [ ] **Step 3: Implement.**
  - Add one piece of state, `missed = { notSaved: [], notReached: [] }`, cleared when a refresh starts.
  - Names come from `holdings` by id, and ids with no match are dropped.
  - Banner order: refreshError, then notSaved, then fxError, then notReached, then failing.

- [ ] **Step 4: Run the tests and watch them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `Investments: a refresh names prices that weren't saved or reached, and stops waiting after 150 seconds`

### Task 5: Docs and the full checks

**Files:**
- Modify: `docs/features.md` (the Investments paragraph, and the line under the scheduled jobs table), `docs/decisions.md` (a new section, "The price feed says what it didn't do", plus its line in the area index)

- [ ] **Step 1: Write the docs.**
  - `features.md`: describe the two new warnings, and that a job reports failure with an error status.
  - `decisions.md`: a blank price is a failure; only saved writes count; the time limits and the resume order; the database check, considered and declined.
- [ ] **Step 2: Run every check in AGENTS.md's "Checks before pushing"**, plus the bot checks. Expected: all pass. Then `node scripts/check-private.mjs --base origin/main` passes.
- [ ] **Step 3: Commit, push and open the pull request** with the template, `Refs SHR-430`.
