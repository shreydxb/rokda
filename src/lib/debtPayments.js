import { isPosted, parseDay } from './day';

// What has been paid on a debt (its drawer's Payments tab). A loan's
// instalments are ordinary expenses filed under the category the household
// keeps for them (debts.payment_category_id), so a debt's payments are the
// money that went out under that category: a whole record filed there, or a
// split record's line filed there. Money coming back into it is not a payment
// and is left out, and so is an instalment dated after today: it is planned,
// not paid, until its day. Amounts are dirhams, as every record's amount is.

/**
 * @param {Array<{ id: string, amount: number|string, occurred_at: string, account_id?: string, merchant?: string|null, category_id?: string|null, is_split?: boolean, transaction_splits?: Array<{ category_id: string, amount: number|string }> }>} transactions
 * @param {string|null|undefined} categoryId
 * @param {Date} [now]
 */
export function debtPayments(transactions, categoryId, now = new Date()) {
  if (!categoryId) return [];
  const rows = [];
  for (const t of transactions ?? []) {
    if (!isPosted(t, now)) continue;
    let paid = 0;
    if (t.is_split) {
      // A split record's lines carry its categories, positive as typed.
      for (const line of t.transaction_splits ?? []) if (line.category_id === categoryId) paid += Math.abs(Number(line.amount) || 0);
      if (Number(t.amount) > 0) paid = 0;
    } else if (t.category_id === categoryId && Number(t.amount) < 0) {
      paid = -Number(t.amount);
    }
    if (paid > 0) rows.push({ id: t.id, date: t.occurred_at, amount: Math.round(paid * 100) / 100, accountId: t.account_id ?? null, merchant: t.merchant ?? null, split: Boolean(t.is_split) });
  }
  // Newest first; a day's records in a fixed order.
  return rows.sort((a, b) => parseDay(b.date) - parseDay(a.date) || (a.id < b.id ? -1 : 1));
}

// How much, how many and over when. `first` says how far back Rokda's record
// goes: a loan older than that was paid before anything was recorded.
export function paymentSummary(rows) {
  if (!rows?.length) return { count: 0, total: 0, first: null, last: null };
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  return { count: rows.length, total: Math.round(total * 100) / 100, first: rows[rows.length - 1].date, last: rows[0].date };
}
