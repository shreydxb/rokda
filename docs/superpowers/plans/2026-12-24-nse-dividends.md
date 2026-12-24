# NSE as a second source for Indian dividends — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Announced Indian dividends show before their ex-date, a split or bonus Yahoo misses is asked about, and past amounts are corrected where NSE's own amount agrees.

**Architecture:** The nightly `dividend-refresh` also asks NSE's public server about each `.NS` share and hands its answer to one new database function. The database merges it into the rows that exist (`dividend_events`, `dividend_splits`), so "Coming up" and "Needs you" need no new reads. Yahoo's listing is still what earns a dividend.

**Tech Stack:** Deno Edge Functions, Postgres (plpgsql), React + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-nse-dividends-design.md`

## Global Constraints

- NSE: `https://mcp.nseindia.in/bhavcopy/cm/mcp`, JSON-RPC `tools/call` of `get_corporate_actions`, no key, no session.
- The run's limits stand: 10 s a request, 90 s in all, `earn_dividends` always runs.
- Two amounts agree within half a percent of NSE's (`0.005`). Two dates are one split within 7 days. "Not on Yahoo" shows from 7 days after the ex-date. Differences cover the last 24 months.
- An NSE failure, an empty answer or a difference never turns the Feed chip amber.
- One migration, backwards compatible: the function now in production must keep working after it and before the deploy.
- Fixtures are hand-written with made-up shares (`ABC.NS`, `XYZ.NS`, `A&B.NS`). No NSE answer is copied, and nothing says which shares the household holds.
- Deno in a cloud session: `npm install deno@2` in a scratch folder, and `--no-lock` on every command (SHR-444). Postgres: the set-up in `AGENTS.md`.

## Review Focus

1. A member recorded a same-day split and bonus as two trades (×2 and ×5), and NSE's merged ratio is ×10. Expect: not asked again, and past amounts divided by 10, not 100. (Task 4)
2. NSE writes an amount with a comma ("Rs 1,000"). Expect: the entry is left out, never read as ₹1. (Task 1)
3. NSE answers empty for a share whose dividend it had announced. Expect: the dividend stays, and the check counts as failed. (Task 2)
4. The two sources date one dividend a day apart. Expect: earned once, on Yahoo's date. (Task 2)
5. NSE and Yahoo are recorded in either order, or at the same moment. Expect: the same rows. (Task 2)

---

### Task 1: Read NSE's answer

**Files:**
- Modify: `supabase/functions/dividend-refresh/sources.ts`
- Create: `supabase/functions/dividend-refresh/fixtures/nse-actions.json`
- Test: `supabase/functions/dividend-refresh/sources.test.ts`

**Interfaces:**
- Produces, exported from `sources.ts`:
  - `NSE_URL: string`
  - `nseSymbol(symbol: string): string | null`: the symbol without `.NS`, percent-encoded; null for any other symbol.
  - `nseRequestBody(sent: string, today: string): string`: the JSON-RPC body, `fromDate` `2000-01-01`, `toDate` 31 December of the year after `today`.
  - `type NseResult = { ok: true; dividends: { ex_date: string; amount: number }[]; splits: SplitItem[]; unread: number } | { ok: false; error: string }`
  - `parseNseActions(body: unknown, sent: string): NseResult`. Entries on one date stay separate; the database combines them.

The answer's shape: `body.result.content[0].text` is a JSON string of
`{ symbol, count, actions: [{ exDate, actionType, purpose, adjustmentFactor }], error?, warning? }`.
`actionType` is `DIVIDEND`, `SPLIT`, `BONUS` or `OTHER`. A bad argument comes back as plain text in the same place.

- [ ] **Step 1: Write the failing tests.** The fixture holds one entry of each kind below, wrapped as above, for `ABC`.

```ts
Deno.test("NSE: the symbol is encoded inside the request, and only NSE's shares are asked about", () => {
  assertEquals(nseSymbol("ABC.NS"), "ABC");
  assertEquals(nseSymbol("A&B.NS"), "A%26B");
  assertEquals([nseSymbol("ABC.BO"), nseSymbol("ABC")], [null, null]);
  const { params } = JSON.parse(nseRequestBody("A%26B", "2026-12-24"));
  assertEquals(params, { name: "get_corporate_actions", arguments: { symbol: "A%26B", fromDate: "2000-01-01", toDate: "2027-12-31" } });
});
```

  A table test, `NSE: a dividend's amount is every amount in its wording`, one entry each:

| `purpose` | amount |
|---|---|
| `Interim Dividend - Rs 5.50 Per Share` | 5.5 |
| `Dividend - Re 1 Per Sh` | 1 |
| `Dividend - Rs  12 Per Share` | 12 |
| `Dividend - Rs12 Per Share` | 12 |
| `Dividend-Rs.7.5/- Per Sh.` | 7.5 |
| `Interim Dividend Rs 11 Per Share/ Special Dividend Rs 46 Per Share` | 57 |
| `Interim Dividend - Rs 10 Per Share Special Dividend - Rs 66 Per Share` | 76 |
| `Annual General Meeting/Dividend - Rs 21.10 Per Share` | 21.1 |
| `Interim Dividend` | left out, `unread` 1 |
| `Dividend - Rs 5 Per Share/Special Dividend` | left out, `unread` 1 |
| `Dividend - Rs 1,000 Per Share` | left out, `unread` 1 |

  A second, `NSE: a ratio comes from the wording and must agree with the factor`:

| `actionType`, `purpose`, factor | ratio |
|---|---|
| BONUS, `Bonus 1:2`, 0.6667 | 1.5 |
| BONUS, `Bonus 4:1`, 0.2 | 5 |
| BONUS, `Bonus 1:3`, 0.75 | 4 / 3 |
| SPLIT, `Face Value Split (Sub-Division) - From Rs 10/- Per Share To Rs 2/- Per Share`, 0.2 | 5 |
| SPLIT, `Face Value Split (Sub-Division) - From Rs2/- Per Share To Re 1/- Per Share`, 0.5 | 2 |
| BONUS, `Bonus Debentures 1:1`, 0.5 | left out, `unread` 1 |
| BONUS, `Bonus 1:1`, 0.2 | left out, `unread` 1 |

  And:
  - `NSE: other actions are ignored`: `OTHER` entries ("Buy Back", "Rights 3:25 @ Premium Rs 10/-", "Annual General Meeting") give nothing and don't count as unread.
  - `NSE: an answer that can't be trusted is a failure`: `ok` is false for a JSON-RPC `error`, plain text instead of JSON, an `error` or a `warning` in the answer, a `symbol` other than `sent`, no `actions` list, and `{}`.
  - `NSE: an empty list is an answer`: `{ ok: true, dividends: [], splits: [], unread: 0 }`. The database decides whether to believe it.
  - `NSE: an entry with no readable date is left out`: `unread` 1.

- [ ] **Step 2: Run them and watch them fail.**
  From `supabase/functions`: `deno test --no-lock --node-modules-dir=none --allow-read dividend-refresh/sources.test.ts`
  Expected: FAIL, the new names aren't exported.

- [ ] **Step 3: Implement.**
  - An amount is `/Dividend\s*-?\s*R[se]\.?\s*(\d+(?:\.\d+)?)(?![\d,])/gi`, and an entry counts only when it matches as many times as the word "dividend" appears.
  - A bonus must be exactly `Bonus A:B`, ratio `(A + B) / B`. A split is `From R[se] X … To R[se] Y`, ratio `X / Y`. Either must satisfy `Math.abs(1 / ratio - adjustmentFactor) < 0.001`.
  - Extend the file's header comment: what NSE gives, that its factor is rounded, and why it needs `%26`.

- [ ] **Step 4: Run them and watch them pass.** Same command.

- [ ] **Step 5: Commit.** `Dividend feed: read NSE's corporate actions`

### Task 2: The database merges NSE's answer

**Files:**
- Create: `supabase/migrations/20261224120000_nse_dividends.sql`
- Test: `supabase/test/migration-behaviour.test.sql`, `supabase/test/rls-policies.test.sql`

**Interfaces:**
- Consumes: `NseResult`, as JSON.
- Produces:
  - `public.record_nse_actions(p_symbol text, p_result jsonb, p_now timestamptz default clock_timestamp()) returns jsonb`, service role only. `p_symbol` is Rokda's (`ABC.NS`). It returns `{ok: true, listed}` or `{ok: true, failed: true, listed: 0}`.
  - `dividend_events.nse_amount numeric(18,6)`, null when NSE hasn't listed that ex-date. `dividend_events.source` may be `'nse'`.
  - `dividend_splits.yahoo_ratio numeric(18,8)`, null when Yahoo doesn't list the split. `ratio` stays the one that counts.
  - `dividend_feed_status()` also returns the rows with `provider = 'nse'`, `kind = 'dividends'`.

- [ ] **Step 1: Write the failing tests**, `D4-01` to `D4-11`, in the style of `D1-08` (`t` is `household_today()`; each case has its own symbol).

| Case | Given | Then |
|---|---|---|
| D4-01 | NSE lists ₹3 on `t + 6`; then Yahoo's check lists only an older dividend | one event, source `nse`, amount and `nse_amount` 3, `INR`, `missed_checks` still 0; `earn_dividends()` makes nothing on it |
| D4-02 | NSE listed ₹3 for `t - 1` at `t - 3`; Yahoo lists it now | the same row (same `id`), source `yahoo`, `nse_amount` 3; the holding earns it once |
| D4-03 | an announced dividend, then successful NSE answers without it, then an empty one | `missed_checks` 1, then 2; the empty answer is a failed check and changes neither count nor row |
| D4-04a | Yahoo: ₹4.40 and a ×2 split; NSE: ₹44, ×2 and ×5 on the split's day | amount 44, `source_factor` 10, `ratio` 10, `yahoo_ratio` 2 |
| D4-04b | Yahoo: ₹10, no split; NSE: ₹10 and a ×5 split on `t - 2` | amount 10. Yahoo then gives ₹2 and the ×5: still 10 |
| D4-04c | Yahoo: ₹1.26; NSE: ₹1.30; no split | amount 1.26, `nse_amount` 1.30 |
| D4-05 | after D4-04a, Yahoo's nightly answer again | `ratio` 10, `yahoo_ratio` 2, source `nse`, amount 44 |
| D4-06 | one ×5 split, Yahoo a day after NSE, recorded in each order | one row, on NSE's date, `yahoo_ratio` 5 |
| D4-07 | D4-04a recorded NSE first and Yahoo first | the same events and splits |
| D4-08 | `ok: false`; an unreadable date; a non-positive ratio; empty for a share with Yahoo dividends; empty for one with only Yahoo splits | events and splits unchanged, `fail_count` one higher each time. Empty for a share with neither is a success |
| D4-09 | Yahoo drops a dividend a holding earned (two checks); NSE alone lists one 3 days later | `superseded_by` null, the dividend flagged `moved_ex_date` |
| D4-10 | the holding has one earned and one received dividend, both corrected as in D4-04a | the earned one follows at ₹44; the received one keeps its figures and is flagged `feed_changed` once |
| D4-11 | Yahoo lists a dividend on `t - 5`, NSE the same amount on `t - 4` | the holding earns one, on `t - 5` |

  In `rls-policies.test.sql`: a member sees the `nse` row of their Indian share through `dividend_feed_status()`, and `record_nse_actions` raises `insufficient_privilege` for `authenticated`.

- [ ] **Step 2: Run them and watch them fail.** Build `rokda_behaviour` as `AGENTS.md` says and run the behaviour file. Expected: `function record_nse_actions(…) does not exist`.

- [ ] **Step 3: Write the migration.** In order:
  1. The new columns; `update dividend_splits set yahoo_ratio = ratio where source = 'yahoo'`; the three checks (`dividend_events_source_check`, `dividend_splits_source_check`, `dividend_feed_state_provider_check`) re-made with `'nse'`.
  2. `private.split_factor_after(text, date, date)` dropped and re-made as `(p_symbol text, p_ex_date date, p_before date, p_yahoo_only boolean)`. With `p_yahoo_only` it multiplies `yahoo_ratio` where not null, otherwise `ratio`.
  3. `private.recompute_event_amounts(p_symbol)`. For a Yahoo event, with `f_all` and `f_yahoo` the two factors:

     ```sql
     case when ev.nse_amount is not null
       and abs(ev.source_amount * f_all - ev.nse_amount) <= 0.005 * ev.nse_amount
       then f_all else f_yahoo end
     ```

     Other sources keep factor 1.
  4. `record_dividend_fetch`, re-made with three changes. It starts with `pg_advisory_xact_lock(hashtextextended('dividend_feed:' || p_symbol, 0))`. `missed_checks` goes up only on rows `where source <> 'nse'`. A Yahoo split within 7 days of an `nse` row (the nearest) only sets that row's `yahoo_ratio`; any other is written as now, with `yahoo_ratio = ratio`.
  5. `record_nse_actions`, taking the same lock and validating as `record_dividend_fetch` does, before it writes anything. Its state row is `(p_symbol, 'nse', 'dividends')`. An answer with no dividends and no splits fails when the share has any `dividend_events` or `dividend_splits` row.
     - Splits: the ratios of one date multiplied and rounded to 8 places. The nearest `yahoo` row within 7 days becomes NSE's (its date and `ratio`, keeping `yahoo_ratio`); otherwise insert.
     - Dividends: the amounts of one date summed. An existing row gets `nse_amount`; one whose source is `nse` also gets the amount, `last_seen_at` and `missed_checks = 0`. A new row is NSE's own.
     - `nse` rows the answer leaves out get `missed_checks + 1`.
     - Then `recompute_event_amounts`.
  6. `private.supersede_moved_events()`, re-made so the replacement has `x.source <> 'nse'`.
  7. `dividend_feed_status()`, re-made with `private.dividend_provider(h) = s.provider or (s.provider = 'nse' and private.dividend_provider(h) = 'yahoo')`.
  8. The same revokes and grants as the functions they replace.

- [ ] **Step 4: Run them and watch them pass.** The behaviour and RLS files, then `bash scripts/verify-migrations.sh` and `bash scripts/verify-concurrency.sh`, one at a time. Every earlier `D1`, `D2` and `D3` case still passes.

- [ ] **Step 5: Commit.** `Dividends: merge NSE's announced dividends, splits and amounts`

### Task 3: The nightly run asks NSE

**Files:**
- Modify: `supabase/functions/dividend-refresh/index.ts`
- Test: `supabase/functions/_shared/scheduledCallers.test.ts`

**Interfaces:**
- Consumes: Task 1's exports and Task 2's RPC.
- Produces: the run's answer gains `nse`, `nse_failures`, `nse_skipped` and `nse_unread`. `failures` and `skipped` go on counting Yahoo and Alpha Vantage only.

- [ ] **Step 1: Write the failing tests.** The fake network gains `mcp.nseindia.in`, which answers an empty list for the symbol asked, and `record_nse_actions`, which collects its bodies in `nseRecords`. Reset both with the others.
  - `dividend-refresh asks NSE about its Indian shares`: with `ABC.NS`, `A&B.NS` and a US share, the symbols sent are `ABC` and `A%26B`, and the recorded `p_symbol`s are `ABC.NS` and `A&B.NS`.
  - `dividend-refresh does everything else when NSE is down`: for a stall, a 500 and an HTML page, Yahoo's records are the same as without NSE, `earnCalls` is 1, the status is 200, `failures` is 0, `nse_failures` is 1, and the recorded result has `ok: false`.
  - `dividend-refresh runs NSE beside the others`: with `requestMs` 200 and `budgetMs` 300 and NSE stalling, Yahoo's two shares are both read, and `nse_skipped` is 1.
  - `dividend-refresh asks NSE first about the share it tried longest ago`: as the Yahoo test, from the state rows with provider `nse`.
  - Change the existing order test to expect two reads of `dividend_feed_state` with the same order. A night with no shares still makes only one, so that test stays as it is.

- [ ] **Step 2: Run them and watch them fail.**
  From `supabase/functions`: `deno test --no-lock --node-modules-dir=none --allow-env --allow-read --allow-net=api.telegram.org,openrouter.ai,supabase.test _shared/scheduledCallers.test.ts`

- [ ] **Step 3: Implement.**
  - `triedLongestAgoFirst(symbols, provider)`, called for `'yahoo'` and `'nse'`.
  - `readNse` goes through `planYahooSymbols(symbols, now)`, keeps those `nseSymbol` accepts, and returns before any read when there are none. Each request is a POST through `fetchJson` with `Content-Type: application/json` and `Accept: application/json, text/event-stream`. A status that isn't OK is a failure.
  - It joins the `Promise.all`, and stops at the deadline as `readYahoo` does.

- [ ] **Step 4: Run them and watch them pass.** Then the whole bot list and `deno check` from `AGENTS.md`, with `--no-lock`.

- [ ] **Step 5: Commit.** `Dividend run: ask NSE about Indian shares beside Yahoo`

### Task 4: The app reads the merged rows

**Files:**
- Modify: `src/lib/dividendHistory.js`, `src/lib/dividendSummary.js`, `src/screens/wealth/Dividends.jsx`
- Test: `src/lib/dividendHistory.test.js`, `src/lib/dividendSummary.test.js`, `src/screens/wealth/Dividends.test.jsx`

**Interfaces:**
- Consumes: `source` and `nse_amount` on events, and the `nse` rows in `dividendFeedStatus`.
- Produces:
  - `splitTradesFor(feedSplit, trades): trade[]` in `dividendHistory.js`, in place of `sameSplit`: of the split trades within 31 days, the one with the feed's ratio, or all of them when their product (to six places) is that ratio, else none.
  - `feedDifferences(input): { symbol, exDate, currency, yahoo: number | null, nse: number }[]`, newest first.
  - `feedStamp(input).nse: null | { checkedAt: string | null, failing: null | { symbol, more: number, lastSuccessAt: string | null } }`. Null when no holding in scope is followed on Yahoo.

- [ ] **Step 1: Write the failing tests.**
  - `dividendHistory`: `splitTradesFor` finds a single trade; finds ×2 and ×5 for a feed split of 10, on one day and four days apart; finds nothing for ×2 alone, or for trades more than 31 days away. `splitsWithTrades` given the ×10 split and both trades returns only the ×10.
  - `dividendSummary`, through `buildDividendInput`:
    - ×2 and ×5 trades with a feed split of 10: `needsYou` doesn't ask about it, and a ₹44 payment before it is ₹4.40 on today's basis.
    - an `nse` event 6 days ahead is a `declared` row in `comingUp`; one 3 days ago is in neither the payments nor `needsYou`, even with a split on its date.
    - `feedDifferences`: Yahoo 1.26 against NSE 1.30 is listed; 10 against 10.04 isn't (within half a percent); an `nse`-only event is listed at 7 days old with `yahoo: null`, and not at 6; nothing older than 24 months, superseded, or for a share out of scope.
    - `feedStamp`: `nse` with the latest success; two failing shares give the first and `more: 1`; `failing` (the amber list) stays empty.
  - `Dividends`, in "the Feed chip": with an NSE failure and a difference the chip still reads `Feed: checked …`, and behind it are:

```text
India, NSE: checked 3 Nov, 05:30
NSE check failing for XYZ.NS and 1 more: last worked 30 Oct
XYZ.NS, 13 Jun: Yahoo INR 1.26 a share, NSE INR 1.30
XYZ.NS, 20 Oct: NSE INR 3.00 a share, not on Yahoo
```

  With no `nse` row yet, the first line is `India, NSE: not checked yet`; a share that never worked ends `never worked`.

- [ ] **Step 2: Run them and watch them fail.** `npx vitest run src/lib/dividendHistory.test.js src/lib/dividendSummary.test.js src/screens/wealth/Dividends.test.jsx`

- [ ] **Step 3: Implement.** `buildDividendInput` keeps `nse` events whose ex-date has passed out of `events`, and passes them as `nseOnly` for `feedDifferences`. Amounts print through `formatPerShare`. The new lines use the quiet style (`dv-ink3`), not `dv-warn`.

- [ ] **Step 4: Run them and watch them pass.** Same command, then `npx vitest run`.

- [ ] **Step 5: Commit.** `Dividends tab: NSE's checks and differences, and a split recorded as two trades`

### Task 5: Docs, checks and the comparison before release

**Files:**
- Modify: `docs/features.md`, `docs/decisions.md`

- [ ] **Step 1: Docs.** In `docs/features.md`: "Coming up" and the Feed chip under Dividends, and the `daily-dividend-refresh` row of the jobs table. In `docs/decisions.md`: a section "NSE beside Yahoo for Indian dividends" with its line in the Wealth index. It covers why Yahoo stays first, why an empty answer proves nothing, why an amount needs NSE's agreement, the 7 days, why the chip stays quiet, and that Kite CLI was looked at and left out (a login by hand every day).

- [ ] **Step 2: Every check in `AGENTS.md`**, "Checks before pushing": lint, Vitest, build, Playwright, the bot and database lists, and the privacy check. Expected: all pass.

- [ ] **Step 3: Compare with production, reading only.** In a throwaway script outside the repository: read the followed symbols, events and splits through the Supabase connector, ask NSE once for each, and apply Tasks 1 and 2's rules on a local database. Post on SHR-478 every stored amount and split that would change, and how many received or presumed dividends would be flagged. If any amount changes that the spec's table doesn't explain, stop and ask the owner.

- [ ] **Step 4: Commit, then open the pull request** (`Refs SHR-478`). The `reviewer` agent, "apply and merge" and the checks after it follow `AGENTS.md`. The temporary `nse-test` function must be gone first, or the release check reports it.

- [ ] **Step 5: The morning after release**, read the nightly run's answer and `dividend_feed_state`: every `.NS` share has an `nse` success, and `nse_unread` is explained. Then close the issue.
