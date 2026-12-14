// Month close (QA-05, SHR-246).
//
// net_worth_snapshots was read but never written: no app writer, no trigger,
// no Edge Function, no cron. The UI said history "builds up month by month",
// which waiting alone would never make true. History accumulates because
// someone closes a month — an explicit, repeatable act — and closing the same
// month twice must change nothing.

import { monthKey, startOfMonth } from './day';

// Snapshots are stored on the 1st of the month they describe.
export function snapshotDateFor(date) {
  const start = startOfMonth(date);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`;
}

export function snapshotMonthKeys(snapshots = []) {
  return new Set(snapshots.map((s) => monthKey(String(s.snapshot_date))));
}

// The most recent COMPLETED month. The current one is still running and is
// shown live from real balances instead.
export function lastClosedMonth(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth() - 1, 1);
}

// Whether the last completed month still needs closing.
export function pendingClose(snapshots = [], now = new Date()) {
  const month = lastClosedMonth(now);
  const key = monthKey(month);
  if (snapshotMonthKeys(snapshots).has(key)) return null;
  return { month, snapshotDate: snapshotDateFor(month), key };
}

// Every completed month from the first one closed to the month just ended
// that has no close, oldest first: the gaps a trend line skips over without a
// word. With nothing closed there is no first month, so none are listed.
export function unclosedMonths(snapshots = [], now = new Date()) {
  const keys = snapshotMonthKeys(snapshots);
  if (keys.size === 0) return [];
  const first = [...keys].sort()[0];
  const [y, m] = first.split('-').map(Number);
  const last = lastClosedMonth(now);
  const out = [];
  for (let d = new Date(y, m - 1, 1); d <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    if (!keys.has(monthKey(d))) out.push(d);
  }
  return out;
}

// The row a close writes. Upserting on (household_id, snapshot_date) — the
// table's existing unique key — makes closing the same month twice idempotent.
// A figure that is not a number is refused rather than stored as zero: a
// closed month is compared against for years, and a missing total is not a
// total of nothing.
//
// parts, when given, is what the totals were made of (netWorthInsights.js
// storedParts); a month closed on figures typed by hand has none.
export function closeRowFor(householdId, snapshotDate, { assets, liabilities, parts = null }) {
  const figure = (value, label) => {
    const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
    if (value == null || !Number.isFinite(n)) throw new Error(`A month cannot close without ${label}.`);
    return n;
  };
  return {
    household_id: householdId,
    snapshot_date: snapshotDate,
    assets: figure(assets, 'its assets'),
    liabilities: figure(liabilities, 'its liabilities'),
    parts,
  };
}

// History exists only if something wrote it. "Not configured yet" is the
// honest state, not "check back next month".
export function historyState(snapshots = []) {
  if (snapshots.length === 0) return 'none';
  if (snapshots.length === 1) return 'started';
  return 'accumulating';
}
