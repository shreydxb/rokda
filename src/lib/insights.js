import { scopedValue } from './scope';
import { monthActualsByCategory } from './budget';
import { isPosted, monthKey, parseDay } from './day';
import { thinMonthKeys } from './thinMonths';
import { isSpendRow, isTransfer, spendDelta } from './transactionKind';
import { amountInCategory, inCategory } from './splits';

// Average of a category's actual spend over the `monthsBack` calendar
// months strictly before (year, month) that have at least one record that
// earns or spends in view (so a brand-new household with 1 month of history
// doesn't get diluted by phantom zero months). A transfer does neither, and
// in one member's view neither does the other member's own record; a month
// of only those halved the average (round 2 of the outside review).
export function trailingAverageByCategory(transactions, year, month, monthsBack, scopeMemberId) {
  const totals = new Map();
  let monthsWithData = 0;
  // Records by month, every one before (year, month), so a thin month is
  // judged against the household's habit and not only against the window.
  const counts = new Map();
  const before = monthKey(new Date(year, month - 1, 1));
  for (const t of transactions) {
    if (isTransfer(t) || scopedValue(t.amount, t, scopeMemberId) === 0) continue;
    const key = monthKey(parseDay(t.occurred_at));
    if (key < before) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const thin = thinMonthKeys(counts);
  for (let i = 1; i <= monthsBack; i++) {
    const d = new Date(year, month - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const key = monthKey(d);
    if (!counts.has(key) || thin.has(key)) continue;
    monthsWithData++;
    const catTotals = monthActualsByCategory(transactions, y, m, scopeMemberId);
    for (const [catId, amt] of catTotals) {
      totals.set(catId, (totals.get(catId) ?? 0) + amt);
    }
  }
  const averages = new Map();
  if (monthsWithData > 0) {
    for (const [catId, sum] of totals) averages.set(catId, sum / monthsWithData);
  }
  return { averages, monthsWithData };
}

function categoryRowsThisMonth(transactions, categoryId, year, month, scopeMemberId, now) {
  return transactions.filter((t) => {
    if (!inCategory(t, categoryId)) return false;
    const d = parseDay(t.occurred_at);
    if (d.getFullYear() !== year || d.getMonth() + 1 !== month) return false;
    if (!(scopeMemberId === null || t.is_shared || t.owner_member_id === scopeMemberId)) return false;
    if (!isPosted(t, now)) return false;
    return isSpendRow(t, scopedValue(t.amount, t, scopeMemberId));
  });
}

// Categories whose spend moved meaningfully vs their own trailing average
// this month -- "meaningfully" means both at least minPct off average AND
// at least minAbsolute of real money, so a category with a tiny average
// (a few AED) doesn't get flagged purely because a single normal purchase
// looks like a huge percentage move. Evidence is the transaction(s) that
// did the most to produce the move, largest first, capped to a couple.
export function notableMoves(
  transactions,
  year,
  month,
  scopeMemberId,
  catById,
  now = new Date(),
  { monthsBack = 6, minAbsolute = 50, minPct = 0.2, limit = 4, evidenceCount = 2 } = {}
) {
  const thisMonth = monthActualsByCategory(transactions, year, month, scopeMemberId, now);
  const { averages, monthsWithData } = trailingAverageByCategory(transactions, year, month, monthsBack, scopeMemberId);
  if (monthsWithData === 0) return [];

  const moves = [];
  for (const [categoryId, actual] of thisMonth) {
    const avg = averages.get(categoryId);
    if (!avg || avg <= 0) continue;
    const delta = actual - avg;
    const pct = delta / avg;
    if (Math.abs(delta) < minAbsolute || Math.abs(pct) < minPct) continue;
    moves.push({ categoryId, categoryName: catById.get(categoryId)?.name ?? 'Uncategorised', actual, avg, delta, pct });
  }
  moves.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  return moves.slice(0, limit).map((m) => {
    const rows = categoryRowsThisMonth(transactions, m.categoryId, year, month, scopeMemberId, now)
      // A split record's evidence is its line in this category, not its whole amount.
      .map((t) => ({ merchant: t.merchant?.trim() || 'Unknown', amount: spendDelta(t, scopedValue(amountInCategory(t, m.categoryId), t, scopeMemberId)), occurred_at: t.occurred_at }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, evidenceCount);
    return { ...m, evidence: rows };
  });
}

// The month's merchants by what was spent with them, on the same basis as the
// category figures beside them: the selected month, posted records only, the
// selected person's share, and net of refunds (a refund from a shop comes off
// that shop's total). It used to rank all of history, so changing the month
// on Insights left this list unchanged. A merchant whose refunds cancel its
// purchases drops off; `count` is its purchases, not its refunds.
const UNNAMED = '\u0000unnamed';

// With `range` ({ from, to }, inclusive days, either end open) it counts
// those dates rather than one month: Activity's Merchants for a quarter, a
// year or every date showed only the range's first month (the review of the
// revamp, phase 4a).
export function topMerchants(transactions, scopeMemberId, { year, month, range = null, now = new Date(), limit = 8 } = {}) {
  const byMerchant = new Map();
  const start = range?.from ? parseDay(range.from) : null;
  const end = range?.to ? parseDay(range.to) : null;
  for (const t of transactions) {
    const d = parseDay(t.occurred_at);
    const inPeriod = range ? (!start || d >= start) && (!end || d <= end) : d.getFullYear() === year && d.getMonth() + 1 === month;
    if (!inPeriod || !isPosted(t, now)) continue;
    if (!(scopeMemberId === null || t.is_shared || t.owner_member_id === scopeMemberId)) continue;
    const v = scopedValue(t.amount, t, scopeMemberId);
    if (!isSpendRow(t, v)) continue;
    // Records with no merchant are one row, marked unnamed: there is no name
    // to search Activity by (the review of the whole revamp).
    const name = t.merchant?.trim() || UNNAMED;
    const row = byMerchant.get(name) ?? { total: 0, count: 0 };
    row.total += spendDelta(t, v);
    if (t.kind !== 'refund') row.count += 1;
    byMerchant.set(name, row);
  }
  return [...byMerchant.entries()]
    .map(([name, row]) => (name === UNNAMED ? { name: 'Unknown', ...row, unnamed: true } : { name, ...row }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

// Activity's Merchants view (the revamp, phase 4): from topMerchants' list,
// how many merchants were paid, what they were paid in all, and the share of
// it that went to the three largest. No share when nothing was spent.
export function merchantSummary(list) {
  const total = list.reduce((s, m) => s + m.total, 0);
  const topThree = list.slice(0, 3).reduce((s, m) => s + m.total, 0);
  return { count: list.length, total, topThree, topThreeShare: total > 0 ? topThree / total : null };
}
