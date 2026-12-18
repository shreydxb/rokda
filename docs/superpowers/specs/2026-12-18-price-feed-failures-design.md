# Price refresh and nightly jobs: say what failed, and finish in time (SHR-430)

Approved by the owner in the conversation on 18 Dec 2026.

## Why

Investment values come from the price feed (`price-refresh`), and dividends
and deposit interest from two nightly jobs. Each of these could write a
wrong price, or report success when nothing was saved. A provider that
stopped answering also held up the whole refresh: Investments kept
"Refreshing…" on until Supabase cut the call off after 150 seconds.

## Goals

1. **A blank price is a failure.** A missing, empty or zero price from any
   provider sets the holding's fetch error, counts as failed, and leaves the
   stored price and its history alone.
2. **Only what was saved counts as updated.**
   - A failed read of the holdings comes back as an error.
   - A refused price write counts as failed, and the holdings it affected
     are listed in the answer.
   - A refused rate write makes the exchange-rate result a failure.
   - Investments names each of these.
3. **The nightly jobs report failure.**
   - A failed `earn_dividends` call returns an error status.
   - Accrual returns an error status, with its counts, when any update fails.
   - A night with nothing due still succeeds.
4. **Refresh finishes within a fixed time.**
   - Every provider request stops after 10 seconds.
   - The whole run has a 120-second budget.
   - Holdings the run doesn't reach are left as they are, and the next run
     starts with them.

## Non-goals

- The API key in stored errors (SHR-412, done).
- Alerting on the jobs' results.
- A database check on the price write. Considered and declined (below).

## Approaches

**Blank prices.**
- **Chosen: fix the readers.** Each provider's reader accepts only a
  positive, finite price. This is where the zero came from, and every price
  passes through a reader.
- **Declined: the readers plus a check in `set_holding_price`.** It would
  only matter for a future provider written carelessly, and it adds a
  production migration.

**Time.**
- **Chosen: a 10-second limit on each request, plus a run budget.** The
  holdings fetched longest ago go first, so whatever a run doesn't reach
  heads the next run.
- **Declined: per-request limits alone.** Today's 25 Yahoo symbols are
  fetched one after another, so 25 stalls at 10 seconds each would still
  pass Supabase's 150-second limit.
- **Declined: a queue or a separate job for Twelve Data.** More moving parts
  than 15 symbols need.

## Design

- **The feed stays in `price-refresh/index.ts`.** Its tests drive the real
  handler over the fake network in `_shared/scheduledCallers.test.ts`, which
  already models the database and the providers. `index.ts` exports a
  `timing` object holding the request limit, the run budget, Twelve Data's
  pause and `sleep`, as `dividend-refresh` already does, so tests can
  shorten them.
- **Readers.**
  - One helper in `index.ts`, `quotedPrice`, returns a positive finite number or nothing.
    Twelve Data, CoinGecko, MFAPI and Yahoo all use it.
  - If it returns nothing, the reader's result is the error "No price in
    response".
- **Timeouts.**
  - A shared `providerFetch(url, init, ms)` in `_shared/providerFetch.ts`
    adds an `AbortSignal` that fires after `ms`, 10 seconds by default. A request that times out fails with
    "No answer within 10 s".
  - `price-refresh` uses it for every provider. `dividend-refresh` uses it
    in `fetchJson`, so a stalled source can't stop `earn_dividends` from
    running.
- **Run budget.**
  - A deadline is set 120 seconds after the request arrives.
  - The rupee rate is fetched first, as now. Then the four providers run
    side by side, and each provider's own requests stay in order.
  - A request (or a Twelve Data batch, counting its pause) starts only if
    it can finish before the deadline. A holding whose request never starts
    is "not reached": it is left untouched, and its failure count does not
    go up.
  - Holdings are read oldest `price_fetched_at` first, with never-fetched
    ones first of all. Twelve Data's symbols keep that order.
- **Counting.**
  - `updated` goes up only when `set_holding_price` returns without an
    error.
  - When the write is refused, the holding counts as failed. Its error is
    saved on the holding as far as the database allows, and its id is
    listed in `notSaved`.
  - A failed read of the holdings returns `{ ok: false, error }`.
  - The answer's holdings part is
    `{ ok, error?, updated, failed, notSaved: [ids], notReached: [ids], historyCaptured }`.
- **Rates.** Each of the three rate writes (`fx_rates`, `fx_rate_history`
  and `households`) has its error checked. All three are still attempted.
  If any is refused, the result is `ok: false`, and the error says which
  write failed.
- **Investments.**
  - The browser stops waiting after 150 seconds (`invoke`'s `timeout`).
  - A failed holdings read shows the existing "Couldn't refresh prices"
    banner.
  - Holdings that weren't saved, or weren't reached, are named in warning
    banners: "X and Y came in but weren't saved: …" and "X wasn't reached
    in time; the next refresh starts with it".
  - Banner order: failed refresh, then not saved, then exchange rates, then
    not reached, then the existing failed feeds.
- **Nightly jobs.** `dividend-refresh` returns status 500 when
  `earn_dividends` fails. `fd-accrual` returns status 500 when `failed > 0`.
  The bodies are unchanged.

## Left to the builder

The exact banner wording, within the screen's existing style.
