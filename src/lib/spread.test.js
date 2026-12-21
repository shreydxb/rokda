import { describe, expect, it } from 'vitest';
import { coversMonths, spreadForMonths } from './spread';
import { monthActualsByCategory } from './budget';

const RENT = 'rent';
const cheque = (extra = {}) => ({ id: 'r1', amount: -11700, kind: 'expense', occurred_at: '2026-11-06', category_id: RENT, is_shared: true, covers_months: 2, ...extra });

describe('coversMonths', () => {
  it('reads a whole number of months from 1 to 24, and 1 for anything else', () => {
    expect(coversMonths({ covers_months: 2 })).toBe(2);
    expect(coversMonths({ covers_months: '3' })).toBe(3);
    expect(coversMonths({ covers_months: null })).toBe(1);
    expect(coversMonths({})).toBe(1);
    expect(coversMonths({ covers_months: 0 })).toBe(1);
    expect(coversMonths({ covers_months: 25 })).toBe(1);
    expect(coversMonths({ covers_months: 1.5 })).toBe(1);
  });
});

describe('spreadForMonths', () => {
  it('counts a payment in each month it covers, a share in each, on the same day', () => {
    const rows = spreadForMonths([cheque()]);
    expect(rows.map((r) => [r.id, r.occurred_at, r.amount, r.spreadPart])).toEqual([
      ['r1', '2026-11-06', -5850, 1],
      ['r1#2', '2026-12-06', -5850, 2],
    ]);
    expect(rows.every((r) => r.spreadOf === 'r1' && r.spreadMonths === 2)).toBe(true);
  });

  it('keeps the cent left over in the first share, so the shares add up', () => {
    const rows = spreadForMonths([cheque({ amount: -100, covers_months: 3 })]);
    expect(rows.map((r) => r.amount)).toEqual([-33.34, -33.33, -33.33]);
  });

  it('moves a day the next month does not have to its last day', () => {
    const rows = spreadForMonths([cheque({ occurred_at: '2026-01-31', covers_months: 3 })]);
    expect(rows.map((r) => r.occurred_at)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it("divides a split record's lines too", () => {
    const split = cheque({ category_id: null, is_split: true, amount: -1000, transaction_splits: [{ category_id: RENT, amount: 800 }, { category_id: 'fees', amount: 200 }] });
    const rows = spreadForMonths([split]);
    expect(rows.map((r) => r.transaction_splits.map((l) => l.amount))).toEqual([
      [400, 100],
      [400, 100],
    ]);
  });

  it("keeps each month's lines equal to its payment and each line's months equal to the line", () => {
    const split = cheque({ category_id: null, is_split: true, amount: -0.06, transaction_splits: [{ category_id: RENT, amount: 0.03 }, { category_id: 'fees', amount: 0.03 }] });
    const rows = spreadForMonths([split]);
    const cents = (n) => Math.round(n * 100);
    for (const r of rows) expect(r.transaction_splits.reduce((sum, l) => sum + cents(l.amount), 0)).toBe(-cents(r.amount));
    expect([0, 1].map((k) => rows.reduce((sum, r) => sum + cents(r.transaction_splits[k].amount), 0))).toEqual([3, 3]);
  });

  it('keeps both totals whole with uneven lines over three months', () => {
    const split = cheque({ category_id: null, is_split: true, covers_months: 3, amount: -1, transaction_splits: [{ category_id: RENT, amount: 0.5 }, { category_id: 'fees', amount: 0.25 }, { category_id: 'misc', amount: 0.25 }] });
    const rows = spreadForMonths([split]);
    const cents = (n) => Math.round(n * 100);
    for (const r of rows) expect(r.transaction_splits.reduce((sum, l) => sum + cents(l.amount), 0)).toBe(-cents(r.amount));
    expect([0, 1, 2].map((k) => rows.reduce((sum, r) => sum + cents(r.transaction_splits[k].amount), 0))).toEqual([50, 25, 25]);
  });

  it('passes every other row through as it is', () => {
    const plain = { id: 'p', amount: -40, occurred_at: '2026-11-03' };
    expect(spreadForMonths([plain, { ...plain, id: 'q', covers_months: 1 }])).toEqual([plain, { ...plain, id: 'q', covers_months: 1 }]);
  });

  it('gives each month its share in the budget, and a share to come only once its month comes', () => {
    const rows = spreadForMonths([cheque()]);
    expect(monthActualsByCategory(rows, 2026, 11, null, new Date('2026-11-29T12:00:00')).get(RENT)).toBe(5850);
    expect(monthActualsByCategory(rows, 2026, 12, null, new Date('2026-11-29T12:00:00')).get(RENT) ?? 0).toBe(0);
    expect(monthActualsByCategory(rows, 2026, 12, null, new Date('2026-12-07T12:00:00')).get(RENT)).toBe(5850);
  });
});
