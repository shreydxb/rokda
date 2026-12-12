import { scopedValue } from './scope';
import { isPosted, parseDay } from './day';
import { isIncomeRow, isSpendRow, spendDelta } from './transactionKind';
import { categoryParts } from './splits';

// Money -> Cash flow (docs/decisions.md, "Cash flow shows where the money
// went"): what came in over a month or a year, by where it came from, and
// where it went, by group, with what was put into savings and what was kept.
// The rules are the ones every other total uses: transfers are neither side,
// a refund nets against spending, a split record counts each line under its
// own category, and a record dated after today is planned, not spent. Pass
// the records through spreadForMonths first, as Budget does, so a payment
// covering several months counts a share in each.

// How many spending groups the flow names before the rest become "Everything
// else": past seven, the bands are too thin to read or to click.
export const NAMED_GROUPS = 6;

const OTHER_INCOME = 'Other income';
const UNCATEGORISED = 'Uncategorised';

function visible(t, scopeMemberId) {
  return scopeMemberId === null || t.is_shared || t.owner_member_id === scopeMemberId;
}

// The rows in [start, end) the scope can see and that have happened.
function rowsIn(transactions, start, end, scopeMemberId, now) {
  return (transactions ?? []).filter((t) => {
    if (!visible(t, scopeMemberId) || !isPosted(t, now)) return false;
    const d = parseDay(t.occurred_at);
    return d >= start && d < end;
  });
}

// A category's group: its top-level parent, or itself.
function groupOf(categoryId, catById) {
  if (!categoryId) return null;
  return catById.get(categoryId)?.parent_id ?? categoryId;
}

/**
 * Where the money came from and went, over [start, end).
 *
 * `sources`: income by group, biggest first. `uses`: spending by group,
 * biggest first, the first NAMED_GROUPS named and the rest as one "Everything
 * else"; then what went into savings categories (`savings: true`, named after the
 * group when there is one), then what
 * was kept (`kept: true`). When more went out than came in, `fromReserves` is
 * the difference and stands with the sources, so both sides of the flow add
 * up to the same total.
 *
 * `income`, `spend` (savings included, as Overview counts it), `spent`
 * (without savings), `putAway`, `kept` (income less spend, may be negative)
 * and `rate` (kept of income; null with no income, docs/decisions.md "A
 * savings rate needs income") are the period's true figures. The flow drops a
 * group whose refunds outweighed its spending, as a band cannot be negative;
 * `hiddenRefunds` is that amount, so the screen can say so.
 */
export function cashFlow(transactions, categories, { start, end, scopeMemberId = null, now = new Date() }) {
  const catById = categories instanceof Map ? categories : new Map((categories ?? []).map((c) => [c.id, c]));
  const incomeBy = new Map();
  const spendBy = new Map();
  const savingsBy = new Map();
  for (const t of rowsIn(transactions, start, end, scopeMemberId, now)) {
    const v = scopedValue(t.amount, t, scopeMemberId);
    if (isIncomeRow(t, v)) {
      const key = groupOf(t.category_id, catById);
      incomeBy.set(key, (incomeBy.get(key) ?? 0) + v);
      continue;
    }
    if (!isSpendRow(t, v)) continue;
    for (const part of categoryParts(t)) {
      const amount = spendDelta(t, scopedValue(part.amount, t, scopeMemberId));
      const key = groupOf(part.categoryId, catById);
      // A savings category, or one inside a savings group, is money put away.
      const savings = Boolean(catById.get(part.categoryId)?.is_savings || catById.get(key)?.is_savings);
      const into = savings ? savingsBy : spendBy;
      into.set(key, (into.get(key) ?? 0) + amount);
    }
  }

  const nameOf = (key, fallback) => (key ? (catById.get(key)?.name ?? fallback) : fallback);
  const sum = (m) => [...m.values()].reduce((s, v) => s + v, 0);
  const byAmount = (a, b) => b.amount - a.amount || a.name.localeCompare(b.name);

  const income = sum(incomeBy);
  const spent = sum(spendBy);
  const putAway = sum(savingsBy);
  const spend = spent + putAway;
  const kept = income - spend;

  const sources = [...incomeBy]
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => ({ key: key ?? 'none', categoryId: key, name: nameOf(key, OTHER_INCOME), amount }))
    .sort(byAmount);

  const groups = [...spendBy].map(([key, amount]) => ({ key: key ?? 'none', categoryId: key, name: nameOf(key, UNCATEGORISED), amount })).sort(byAmount);
  const shown = groups.filter((g) => g.amount > 0);
  const hiddenRefunds = -groups.filter((g) => g.amount < 0).reduce((s, g) => s + g.amount, 0);
  const uses = shown.slice(0, NAMED_GROUPS);
  const rest = shown.slice(NAMED_GROUPS);
  if (rest.length === 1) uses.push(rest[0]);
  else if (rest.length > 1) uses.push({ key: 'rest', categoryId: null, name: 'Everything else', amount: rest.reduce((s, g) => s + g.amount, 0), groups: rest });
  if (putAway > 0) uses.push({ key: 'savings', categoryId: null, name: savingsBy.size === 1 ? nameOf([...savingsBy.keys()][0], 'Into savings') : 'Into savings', amount: putAway, savings: true, groups: [...savingsBy.keys()] });
  if (kept > 0) uses.push({ key: 'kept', categoryId: null, name: 'Kept', amount: kept, kept: true });

  const fromReserves = kept < 0 ? -kept : 0;
  return {
    income,
    spend,
    spent,
    putAway,
    kept,
    rate: income > 0 ? kept / income : null,
    sources,
    uses,
    fromReserves,
    hiddenRefunds,
    hasData: income > 0 || spend !== 0,
  };
}

/**
 * Month by month, the `count` months up to and including year/month: what
 * came in, went out (savings included) and was kept, with the month's rate.
 * A month after today has not happened and is left off; the running month is
 * marked `running`.
 */
export function monthlyFlow(transactions, categories, { year, month, count = 12, scopeMemberId = null, now = new Date() }) {
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = new Date(year, month - 1 - i, 1);
    if (start > now) continue;
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const f = cashFlow(transactions, categories, { start, end, scopeMemberId, now });
    out.push({
      key: `${start.getFullYear()}-${start.getMonth() + 1}`,
      year: start.getFullYear(),
      month: start.getMonth() + 1,
      income: f.income,
      spend: f.spend,
      putAway: f.putAway,
      kept: f.kept,
      rate: f.rate,
      hasData: f.hasData,
      running: now >= start && now < end,
    });
  }
  return out;
}

/**
 * The savings rate over finished months with records: all that was kept over
 * all that came in, so a month of large income weighs as much as it should,
 * rather than an average of monthly percentages. The running month is left
 * out, as half a month's income against half its bills says little. Null
 * when no finished month had income.
 */
export function averageRate(months) {
  const done = months.filter((m) => !m.running && m.hasData);
  const income = done.reduce((s, m) => s + m.income, 0);
  if (!(income > 0)) return null;
  const kept = done.reduce((s, m) => s + m.kept, 0);
  return { rate: kept / income, months: done.length, income, kept };
}
