// Synced copy of src/lib/recurring.js (trimmed to what the Telegram
// assistant's tools need) -- see scope.js in this same directory for why.
import { addMonthsClamped, parseDay, startOfDay } from './day.js';

// The nth occurrence of a schedule, always measured from the stored anchor
// date rather than by repeatedly stepping the previous result (QA-07).
// intervalCount generalises "every quarter"/"every year" into "every N of
// this unit" -- see the same parameter in src/lib/recurring.js.
export function occurrenceAt(anchorDate, cadence, n, intervalCount = 1) {
  const anchor = parseDay(anchorDate);
  const every = Math.max(1, Number(intervalCount) || 1);
  if (cadence === 'weekly') {
    const d = new Date(anchor);
    d.setDate(d.getDate() + 7 * every * n);
    return d;
  }
  if (cadence === 'monthly') return addMonthsClamped(anchor, every * n);
  if (cadence === 'quarterly') return addMonthsClamped(anchor, 3 * every * n);
  if (cadence === 'yearly') return addMonthsClamped(anchor, 12 * every * n);
  return anchor;
}

// EVERY occurrence inside the window, not just the first (QA-07).
export function occurrencesInWindow(dateStr, cadence, days, now = new Date(), intervalCount = 1) {
  const today = startOfDay(now);
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + days);
  const occurrences = [];
  for (let n = 0; n < 1000; n++) {
    const occurrence = occurrenceAt(dateStr, cadence, n, intervalCount);
    if (occurrence > horizon) break;
    if (occurrence >= today) occurrences.push(occurrence);
  }
  return occurrences;
}

// The most recent occurrence that has already come due as of `now`, or null
// if the very first occurrence (the stored anchor itself) hasn't arrived yet.
// The same as src/lib/recurring.js's, which billStatus uses: rollForward always
// lands on a future-or-today occurrence (fine for display, since it assumes
// every earlier cycle was already paid), but checking payment status needs
// the opposite -- the cycle that just came due and hasn't been confirmed
// paid yet, however stale the stored anchor date has gotten since.
export function lastDueOccurrence(dateStr, cadence, now = new Date(), intervalCount = 1) {
  const today = startOfDay(now);
  let n = 0;
  let occurrence = occurrenceAt(dateStr, cadence, 0, intervalCount);
  if (occurrence >= today) return null;
  while (occurrence < today && n < 1000) {
    n += 1;
    occurrence = occurrenceAt(dateStr, cadence, n, intervalCount);
  }
  return occurrenceAt(dateStr, cadence, n - 1, intervalCount);
}

// How many days either side of its date a payment still counts as this
// occurrence. A bill is paid on or near its date; a salary moves with bank
// holidays and payroll cut-offs, so expected income gets a wider window.
export function matchWindowDays(row) {
  return Number(row.amount) > 0 ? 10 : 5;
}

export function upcomingItems(rows, days, now = new Date()) {
  return rows
    .filter((r) => r.active !== false)
    .flatMap((r) =>
      occurrencesInWindow(r.next_due_date, r.cadence, days, now, r.interval_count)
        // A schedule with an end date (the last EMI, the last premium) has no
        // occurrences after it.
        .filter((dueDate) => !r.ends_on || dueDate <= parseDay(r.ends_on))
        .map((dueDate, index) => ({
          ...r,
          dueDate,
          occurrenceKey: `${r.id}@${dueDate.getFullYear()}-${dueDate.getMonth() + 1}-${dueDate.getDate()}#${index}`,
        })),
    )
    .sort((a, b) => a.dueDate - b.dueDate);
}
