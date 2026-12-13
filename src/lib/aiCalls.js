import { householdToday } from './day';

// The bot's calls to its AI over a window (Settings → Telegram, Diagnostics):
// how many, how many ended without error, and what they cost, by day.
// A cost is what the AI service reported with the call, in US dollars; a call
// that reported none (turned away, or failed) is counted as unknown, never as
// free and never estimated (docs/decisions.md, "The bot's AI calls say what
// they cost").

const known = (cost) => cost !== null && cost !== undefined && cost !== '' && Number.isFinite(Number(cost));

/**
 * @param {Array<{ occurred_at: string, success: boolean, cost?: number|string|null }>} rows
 * @param {number} [dayCount] how many of the latest days to list
 */
export function callSummary(rows = [], dayCount = 14) {
  const byDay = new Map();
  let ok = 0;
  let cost = 0;
  let costUnknown = 0;
  for (const r of rows) {
    if (r.success) ok += 1;
    const day = householdToday(new Date(r.occurred_at));
    const entry = byDay.get(day) ?? { day, calls: 0, cost: 0, costUnknown: 0 };
    entry.calls += 1;
    if (known(r.cost)) {
      entry.cost += Number(r.cost);
      cost += Number(r.cost);
    } else {
      entry.costUnknown += 1;
      costUnknown += 1;
    }
    byDay.set(day, entry);
  }
  const days = [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, dayCount);
  return {
    calls: rows.length,
    withoutError: rows.length > 0 ? ok / rows.length : null,
    cost,
    costUnknown,
    days,
  };
}

// A cost in dollars, to the cent, or to a hundredth of a cent when it is
// less than one: one call costs a small fraction of a cent.
export function usdText(amount) {
  if (!known(amount)) return '';
  const n = Number(amount);
  if (n === 0) return 'US$ 0';
  return `US$ ${n.toFixed(n < 1 ? 4 : 2)}`;
}
