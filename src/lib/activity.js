import { isPosted, parseDay } from './day';
import { scopedValue } from './scope';

// The arithmetic behind Activity's list and its summary line. It is the same
// arithmetic Home and Budget use: a member's view counts their own records in
// full and half of each shared one (scopedValue), and a refund nets against
// spend rather than counting as income (transactionKind.js).

// Which records Activity counts: posted (dated today or earlier), scheduled
// (dated after today), or both. Totals on every other screen are posted-only;
// a record dated next week is a plan, not money that has moved.
export const DATE_BASES = [
  { id: 'posted', label: 'Posted' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'all', label: 'All' },
];

export function matchesDateBasis(row, basis, now = new Date()) {
  if (basis === 'all') return true;
  return basis === 'scheduled' ? !isPosted(row, now) : isPosted(row, now);
}

// What a record contributes to the selected person's figures: all of it for
// the household or their own record, half of a shared one, nothing of the
// other person's. Rows show this beside the full amount when they differ.
// `amount` defaults to the whole record's; Activity narrowed to a category
// passes a split record's line in that category instead.
export function shareOf(row, scopeMemberId, amount = row.amount) {
  return scopedValue(amount, row, scopeMemberId);
}

const wholeAmount = (row) => row.amount;

// The summary line's figures: income, and spending split into what was bought
// and what came back, so "net spend" can be seen to be purchases less refunds.
export function activitySummary(rows, scopeMemberId, amountOf = wholeAmount) {
  const summary = { income: 0, purchases: 0, refunds: 0, spend: 0, transfers: 0 };
  for (const row of rows) {
    const v = shareOf(row, scopeMemberId, amountOf(row));
    // Counted, so the line can say it left them out, but in neither total.
    if (row.kind === 'transfer') summary.transfers += 1;
    else if (row.kind === 'refund') summary.refunds += v;
    else if (v < 0) summary.purchases += -v;
    else summary.income += v;
  }
  summary.spend = summary.purchases - summary.refunds;
  return summary;
}

// A record with no category to show for itself: Activity's "Uncategorised"
// and the monthly review's count. A transfer has none to give, and a split
// record's categories are its lines.
export function isUncategorised(row) {
  return row.kind !== 'transfer' && !row.is_split && !row.category_id;
}

// The refunds filed with their purchase (a refund link): each takes the
// purchase's category and has none of its own to choose, which the database
// refuses (refund_integrity), so none is asked of them (the review of the
// whole revamp).
export function refundsWithPurchase(links = []) {
  return new Set(links.filter((l) => l.kind === 'refund').map((l) => l.to_transaction_id));
}

// The list's order. Largest and smallest are by size of the amount, either
// direction.
export function sortRows(rows, sort) {
  const byDate = (a, b) => (a.occurred_at < b.occurred_at ? -1 : a.occurred_at > b.occurred_at ? 1 : 0);
  if (sort === 'oldest') return [...rows].sort(byDate);
  if (sort === 'largest') return [...rows].sort((a, b) => Math.abs(Number(b.amount)) - Math.abs(Number(a.amount)));
  if (sort === 'smallest') return [...rows].sort((a, b) => Math.abs(Number(a.amount)) - Math.abs(Number(b.amount)));
  return [...rows].sort((a, b) => byDate(b, a));
}

// A row's date: the year is added once it isn't this year's.
export function rowDateLabel(occurredAt, now = new Date()) {
  const d = parseDay(occurredAt);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
