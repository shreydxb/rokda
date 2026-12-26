// Money -> Spending's figures: twelve months by group, a month's days, and
// the shops. Every one counts the rows Home and Budget count (budget.js
// monthSpendRows), so a month is the same figure on all three.
import { scopedValue } from './scope';
import { isPosted, monthKey } from './day';
import { categoryParts } from './splits';
import { isSpendRow, spendDelta } from './transactionKind';
import { inDateRange } from './activityLink';
import { NO_GROUP, runningByGroup } from './monthByDay';

const pad = (n) => String(n).padStart(2, '0');
const cents = (v) => Math.round(v * 100) / 100;

// The moment a month is looked at from: today in the running one, the last
// day of any before it. monthByDay reads a finished month whole from it.
export function monthEnd(year, month, now = new Date()) {
  return now.getFullYear() === year && now.getMonth() + 1 === month ? now : new Date(year, month, 0, 12);
}

/** The twelve months up to (year, month), oldest first, each with its groups' spending. */
export function twelveMonths({ transactions, categories, year, month, scopeMemberId = null, now = new Date() }) {
  const catById = new Map(categories.map((c) => [c.id, c]));
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(year, month - 12 + i, 1);
    const running = runningByGroup(transactions, d.getFullYear(), d.getMonth() + 1, scopeMemberId, now, catById);
    const groups = new Map([...running].map(([id, line]) => [id, cents(line[line.length - 1])]));
    return {
      key: monthKey(d),
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      running: monthKey(d) === monthKey(now),
      total: cents([...groups.values()].reduce((s, v) => s + v, 0)),
      groups,
    };
  });
}

// A running line as what each day spent. `strong` is where the calendar's
// colour is full: three times the middle day that spent anything, so the day
// the rent goes out doesn't leave every other one looking empty.
export function dayAmounts(line) {
  const days = line.map((v, i) => cents(v - (i ? line[i - 1] : 0)));
  const spent = days.filter((v) => v > 0).sort((a, b) => a - b);
  const mid = Math.floor(spent.length / 2);
  const median = spent.length === 0 ? 0 : spent.length % 2 ? spent[mid] : (spent[mid - 1] + spent[mid]) / 2;
  const most = spent[spent.length - 1];
  return { days, strong: median * 3, most: most ? { day: days.indexOf(most) + 1, amount: most } : null, none: days.filter((v) => v === 0).length };
}

// Posted spending between two days in view, each record with the parts of it
// that are in `group` (every part without one).
function spendingBetween({ transactions, categories, scopeMemberId = null, from, to, group = null, now = new Date() }) {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const groupOf = (id) => (id ? (catById.get(id)?.parent_id ?? id) : NO_GROUP);
  return transactions.flatMap((t) => {
    if (!inDateRange(t, from, to) || !isPosted(t, now)) return [];
    if (!(scopeMemberId === null || t.is_shared || t.owner_member_id === scopeMemberId)) return [];
    if (!isSpendRow(t, scopedValue(t.amount, t, scopeMemberId))) return [];
    const parts = categoryParts(t)
      .map((p) => ({ group: groupOf(p.categoryId), amount: spendDelta(t, scopedValue(p.amount, t, scopeMemberId)) }))
      .filter((p) => group === null || p.group === group);
    return parts.length ? [{ t, parts, amount: cents(parts.reduce((s, p) => s + p.amount, 0)) }] : [];
  });
}

/** One day's records, biggest first; money back is below nothing. */
export function dayRows({ year, month, day, ...rest }) {
  const on = `${year}-${pad(month)}-${pad(day)}`;
  return spendingBetween({ ...rest, from: on, to: on }).sort((a, b) => b.amount - a.amount);
}

// One shop is typed many ways ("Noon.com", "NOON COM"): letters and digits
// alone say which it is.
export function shopKey(name) {
  const text = String(name ?? '').toLowerCase();
  return text.replace(/[^\p{L}\p{N}]/gu, '') || text.trim();
}

/** Where the money was spent between two days, most first, net of refunds. */
export function shops(args) {
  const byShop = new Map();
  for (const { t, parts, amount } of spendingBetween(args)) {
    const key = shopKey(t.merchant);
    const shop = byShop.get(key) ?? { total: 0, count: 0, names: new Map(), groups: new Map() };
    shop.total += amount;
    // A payment spread over months is one payment.
    if (t.kind !== 'refund' && !(t.spreadPart > 1)) shop.count += 1;
    if (key) shop.names.set(t.merchant.trim(), (shop.names.get(t.merchant.trim()) ?? 0) + 1);
    for (const p of parts) shop.groups.set(p.group, (shop.groups.get(p.group) ?? 0) + p.amount);
    byShop.set(key, shop);
  }
  const biggest = (map) => [...map].sort((a, b) => b[1] - a[1])[0]?.[0];
  return [...byShop]
    .map(([key, s]) => ({ key, name: key ? biggest(s.names) : 'No shop named', total: cents(s.total), count: s.count, group: biggest(s.groups), ...(key ? {} : { unnamed: true }) }))
    .filter((s) => s.total > 0)
    .sort((a, b) => b.total - a.total);
}

// The groups that made a month unlike the usual one: up to two, pulling the
// same way it went. Nothing for a month within a twentieth of usual.
export function whyDifferent({ spent, usualByNow, groups }) {
  if (usualByNow === null || usualByNow < 1) return [];
  const gap = spent - usualByNow;
  if (Math.abs(gap) < usualByNow * 0.05) return [];
  return groups
    .map((g) => ({ id: g.id, name: g.name, gap: g.spent - (g.usualByNow ?? 0) }))
    .filter((g) => Math.sign(g.gap) === Math.sign(gap) && Math.abs(g.gap) >= 50)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .slice(0, 2);
}

