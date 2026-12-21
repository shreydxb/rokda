import { describe, expect, it } from 'vitest';
import { debtPayments, paymentSummary } from './debtPayments';

const EMI = 'cat-emi';
const tx = (id, date, amount, extra = {}) => ({ id, occurred_at: date, amount, account_id: 'bank', merchant: 'Car EMI', category_id: EMI, ...extra });

describe('debtPayments', () => {
  it('lists the money paid out under the debt\'s category, newest first', () => {
    const rows = debtPayments([tx('a', '2026-09-03', -2000), tx('b', '2026-11-03', -2000), tx('c', '2026-10-03', -2000), tx('x', '2026-10-05', -50, { category_id: 'other' })], EMI);
    expect(rows.map((r) => [r.id, r.amount])).toEqual([
      ['b', 2000],
      ['c', 2000],
      ['a', 2000],
    ]);
  });

  it('counts a split record\'s line filed there, and only that line', () => {
    const split = tx('s', '2026-10-03', -2500, { category_id: null, is_split: true, transaction_splits: [{ category_id: EMI, amount: 2000 }, { category_id: 'fees', amount: 500 }] });
    expect(debtPayments([split], EMI)).toEqual([{ id: 's', date: '2026-10-03', amount: 2000, accountId: 'bank', merchant: 'Car EMI', split: true }]);
  });

  it('leaves out money coming back in under the category', () => {
    expect(debtPayments([tx('r', '2026-10-03', 100, { kind: 'refund' })], EMI)).toEqual([]);
  });

  it('leaves out an instalment dated after today, whole or split, until its day', () => {
    const now = new Date(2026, 10, 10);
    const future = tx('f', '2026-12-03', -2000);
    const futureSplit = tx('fs', '2026-11-11', -2500, { category_id: null, is_split: true, transaction_splits: [{ category_id: EMI, amount: 2000 }, { category_id: 'fees', amount: 500 }] });
    const rows = debtPayments([tx('a', '2026-10-03', -2000), tx('b', '2026-11-10', -2000), future, futureSplit], EMI, now);
    expect(rows.map((r) => r.id)).toEqual(['b', 'a']);
    expect(paymentSummary(rows)).toEqual({ count: 2, total: 4000, first: '2026-10-03', last: '2026-11-10' });
    expect(debtPayments([future, futureSplit], EMI, new Date(2026, 11, 3)).map((r) => r.id)).toEqual(['f', 'fs']);
  });

  it('lists nothing until the debt has a category', () => {
    expect(debtPayments([tx('a', '2026-09-03', -2000)], null)).toEqual([]);
  });
});

describe('paymentSummary', () => {
  it('adds the payments up and says how far back the record goes', () => {
    const rows = debtPayments([tx('a', '2026-09-03', -2000), tx('b', '2026-11-03', -2000.5)], EMI);
    expect(paymentSummary(rows)).toEqual({ count: 2, total: 4000.5, first: '2026-09-03', last: '2026-11-03' });
  });

  it('is empty with no payments', () => {
    expect(paymentSummary([])).toEqual({ count: 0, total: 0, first: null, last: null });
  });
});
