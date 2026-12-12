import { scopedValue } from './scope';
import { parseDay } from './day';
import { occurrenceAt, settlesReminder } from './recurring';
import { budgetGroupSpend, monthBudgetTrack } from './budget';
import { trailingAverageByCategory } from './insights';
import { USUAL_MONTHS } from './budgetTable';

// What Budget says beyond spent of budget (docs/decisions.md, "Budget says
// what is safe to spend"): how much is safe a day for the rest of the month,
// where the month is heading, how the last months went, and where the
// household spends every month without a budget.

const groupOf = (catById, id) => catById.get(id)?.parent_id ?? id;

// A schedule's due dates within one calendar month, up to its last date.
export function occurrencesInMonth(row, year, month) {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0);
  const last = row.ends_on ? parseDay(row.ends_on) : null;
  const dates = [];
  for (let n = 0; n < 1000; n += 1) {
    const due = occurrenceAt(row.next_due_date, row.cadence, n, row.interval_count);
    if (due > end || (last && due > last)) break;
    if (due >= start) dates.push(due);
  }
  return dates;
}

// The month's bills in the budgeted groups: what was already paid (a record
// settles the occurrence as the reminders read it, recurring.js
// settlesReminder) and what is still to come, a late bill included. A bill
// with no category cannot be placed in a group, so it is left out; income
// and transfers are not bills.
export function billsInMonth({ recurring = [], transactions = [], groupIds, catById, year, month, scopeMemberId = null, now = new Date() }) {
  let paid = 0;
  let toCome = 0;
  const items = [];
  for (const row of recurring) {
    if (row.active === false || !(Number(row.amount) < 0) || !row.category_id || row.transfer_to_account_id) continue;
    if (!groupIds.has(groupOf(catById, row.category_id))) continue;
    const value = scopedValue(Math.abs(Number(row.amount)), row, scopeMemberId);
    if (!(value > 0)) continue;
    for (const due of occurrencesInMonth(row, year, month)) {
      const settled = transactions.some((t) => settlesReminder(row, t, due, now));
      if (settled) paid += value;
      else {
        toCome += value;
        items.push({ id: row.id, name: row.name, due, value });
      }
    }
  }
  return { paid, toCome, items: items.sort((a, b) => a.due - b.due) };
}

// The rest of the current month: what is left of the budget, what is safe to
// spend a day once the bills still to come are set aside, and where the month
// is heading. The forecast adds to what was spent the bills still to come and
// the day-to-day spending so far (spent less the bills paid) carried at its
// daily rate to the month's end; it waits until a third of the month has
// gone, as the pace does (budget.js monthPace). Null for a month that is not
// the current one.
export function monthOutlook({ spent, limit, pace, bills }) {
  if (!pace.isCurrentMonth) return null;
  const daysLeft = pace.totalDays - pace.elapsedDays + 1;
  const left = limit - spent;
  const free = left - bills.toCome;
  const perDay = free > 0 ? free / daysLeft : 0;
  let forecast = null;
  if (pace.canProject) {
    const dayToDay = Math.max(0, spent - bills.paid);
    forecast = spent + bills.toCome + (dayToDay / pace.elapsedDays) * (pace.totalDays - pace.elapsedDays);
  }
  return { left, daysLeft, billsToCome: bills.toCome, perDay, forecast, overBy: forecast !== null && forecast > limit ? forecast - limit : 0 };
}

// The months before this one that had a spending budget, newest first, each
// with what was budgeted and spent in its groups (budget.js monthBudgetTrack,
// so each reads as Budget read it then), up to `count` months back.
export function trackRecord({ budgets = [], categories = [], transactions = [], year, month, scopeMemberId = null, now = new Date(), count = 6 }) {
  const months = [];
  for (let i = 1; i <= count; i += 1) {
    const d = new Date(year, month - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const track = monthBudgetTrack({ budgets, categories, transactions, year: y, month: m, scopeMemberId, now });
    if (!track) continue;
    months.push({ year: y, month: m, budgeted: track.budgeted, spent: track.spent, within: track.spent <= track.budgeted + 0.005 });
  }
  return { months, within: months.filter((r) => r.within).length };
}

// Groups the household spends in most months that this month has no budget
// for: their usual month (the average over up to six earlier months with
// records, as Budget's Usual reads it) at least `min`, largest first, with
// what was spent in them this month so far. Savings categories are targets,
// not spending, so they are not offered.
export function notBudgeted({ budgets = [], categories = [], transactions = [], year, month, scopeMemberId = null, now = new Date(), min = 100, limit = 5 }) {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const budgetedGroups = new Set(budgets.filter((b) => b.year === year && b.month === month).map((b) => groupOf(catById, b.category_id)));
  const { averages } = trailingAverageByCategory(transactions, year, month, USUAL_MONTHS, scopeMemberId);
  const usual = new Map();
  for (const [id, amount] of averages) {
    const groupId = groupOf(catById, id);
    usual.set(groupId, (usual.get(groupId) ?? 0) + amount);
  }
  const candidates = [...usual]
    .filter(([groupId, amount]) => {
      const cat = catById.get(groupId);
      return cat && cat.kind === 'expense' && !cat.is_savings && !budgetedGroups.has(groupId) && amount >= min;
    })
    .map(([groupId, amount]) => ({ categoryId: groupId, name: catById.get(groupId).name, usual: amount }));
  const spend = budgetGroupSpend(transactions, candidates.map((c) => c.categoryId), catById, year, month, scopeMemberId, now);
  return candidates
    .map((c) => ({ ...c, spent: spend.groups.get(c.categoryId) ?? 0 }))
    .sort((a, b) => b.usual - a.usual)
    .slice(0, limit);
}

// The amount a new budget is offered at: the usual month rounded up to the
// next 50.
export function suggestedLimit(usual) {
  return Math.ceil(usual / 50) * 50;
}
