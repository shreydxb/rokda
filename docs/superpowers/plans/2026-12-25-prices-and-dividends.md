# Prices and dividends: build plan

**Spec:** `docs/superpowers/specs/2026-12-25-prices-and-dividends-design.md`.
Built in one session, test-first, in this order.

1. **Database** (`20261225081410_prices_and_dividends.sql`): `dividend_events.nse_special`,
   kept by `record_nse_actions`; `skip_missed_dividend(p_holding_id, p_event_id, p_member_id)`;
   the primary key of `dividend_special_parts`; `evening-price-refresh` in
   `schedule_all_jobs`. Tests D4-17 to D4-19, SHR-386 and SHR-482 in
   `migration-behaviour.test.sql`, and "Not ours" in `rls-policies.test.sql`.
2. **Functions:** `parseNseActions` gives each dividend's `special` (null when
   not known); `price-refresh` reads `only`.
3. **App:** `unitsOnExDate`, `sameAmount` and `nseSpecial` in
   `dividendHistory.js`; the `missed` kind in `needsYou`; "Add it" through the
   address (`&add={event}`) to `HoldingDrawer` and `DividendForm`'s `preset`.
4. **Docs and the jobs' check** (`scripts/verify-cron-targets.sql`).

Order on "apply and merge": the migration works with the functions now in
production. An older `dividend-refresh` sends no `special`, which is stored as
not known. An older `price-refresh` ignores `only` and refreshes everything, so
merge before 14:00 UTC on a weekday, or accept one full run.
