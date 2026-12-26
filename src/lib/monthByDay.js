// This month's spending day by day, beside the household's usual month: the
// line Home draws and the groups under it. The same rows as Budget's actuals
// (budget.js monthSpendRows), so every figure here adds up to "Spent".
import { scopedValue } from './scope';
import { monthKey, parseDay } from './day';
import { categoryParts } from './splits';
import { spendDelta } from './transactionKind';
import { daysInMonth, monthSpendRows } from './budget';
import { closedMonths } from './forecast';

export const USUAL_MONTHS = 6;
// Spending filed under nothing, as a group of its own.
export const NO_GROUP = 'none';

// What was spent by the end of each day, by group: Map id -> [day 1, day 2, …].
export function runningByGroup(transactions, year, month, scopeMemberId, now, catById) {
  const days = daysInMonth(year, month);
  const byGroup = new Map();
  for (const t of monthSpendRows(transactions, year, month, scopeMemberId, now)) {
    const day = parseDay(t.occurred_at).getDate();
    for (const part of categoryParts(t)) {
      const id = part.categoryId ? (catById.get(part.categoryId)?.parent_id ?? part.categoryId) : NO_GROUP;
      if (!byGroup.has(id)) byGroup.set(id, Array(days).fill(0));
      byGroup.get(id)[day - 1] += spendDelta(t, scopedValue(part.amount, t, scopeMemberId));
    }
  }
  for (const line of byGroup.values()) for (let i = 1; i < days; i += 1) line[i] += line[i - 1];
  return byGroup;
}

const sumLines = (lines, length) => Array.from({ length }, (_, i) => lines.reduce((s, line) => s + line[i], 0));

/**
 * `transactions` as spreadForMonths gives them. Returns the month's lines to
 * today, the usual month's to its end (the average of up to six finished
 * months, a nearly empty one left out), and each group, most spent first.
 */
export function monthByDay({ transactions, categories, scopeMemberId = null, now = new Date() }) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const days = daysInMonth(year, month);
  const today = now.getDate();
  const catById = new Map(categories.map((c) => [c.id, c]));

  const past = [];
  const kept = closedMonths(transactions, now, scopeMemberId);
  for (let i = 1; i <= USUAL_MONTHS; i += 1) {
    const d = new Date(year, month - 1 - i, 1);
    if (kept.has(monthKey(d))) past.push(runningByGroup(transactions, d.getFullYear(), d.getMonth() + 1, scopeMemberId, now, catById));
  }
  // Months differ in length: the last day carries the whole of a longer one,
  // and a shorter one stands at its total for the days this one has more.
  const at = (line, i) => line[i === days - 1 ? line.length - 1 : Math.min(i, line.length - 1)];
  const usualOf = (id) => Array.from({ length: days }, (_, i) => past.reduce((s, m) => s + (m.has(id) ? at(m.get(id), i) : 0), 0) / past.length);

  const spent = runningByGroup(transactions, year, month, scopeMemberId, now, catById);
  const ids = new Set([...spent.keys(), ...past.flatMap((m) => [...m.keys()])]);
  const groups = [...ids]
    .map((id) => {
      const line = (spent.get(id) ?? Array(days).fill(0)).slice(0, today);
      const usual = past.length ? usualOf(id) : null;
      return { id, name: id === NO_GROUP ? 'Uncategorised' : (catById.get(id)?.name ?? 'Uncategorised'), line, usual, spent: line[today - 1], usualByNow: usual ? usual[today - 1] : null, usualMonth: usual ? usual[days - 1] : null };
    })
    // A group is worth a row when it has spending now, or usually does.
    .filter((g) => g.spent > 0.005 || (g.usualMonth ?? 0) >= 1)
    .sort((a, b) => b.spent - a.spent || (b.usualMonth ?? 0) - (a.usualMonth ?? 0));
  const all = [...ids].map((id) => (spent.get(id) ?? Array(days).fill(0)).slice(0, today));
  const line = sumLines(all, today);
  const usual = past.length ? sumLines([...ids].map(usualOf), days) : null;
  return {
    days,
    today,
    line,
    usual,
    spent: line[today - 1],
    usualByNow: usual ? usual[today - 1] : null,
    usualMonth: usual ? usual[days - 1] : null,
    monthsUsed: past.length,
    groups,
  };
}
