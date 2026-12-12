import { describe, expect, it } from 'vitest';
import { billsInMonth, monthOutlook, notBudgeted, occurrencesInMonth, suggestedLimit, trackRecord } from './budgetInsights';
import { monthPace } from './budget';

const NOW = new Date(2026, 10, 16, 12); // 16 November 2026
const CATEGORIES = [
  { id: 'home', name: 'Home', kind: 'expense', parent_id: null },
  { id: 'rent', name: 'Rent', kind: 'expense', parent_id: 'home' },
  { id: 'food', name: 'Food', kind: 'expense', parent_id: null },
  { id: 'fun', name: 'Going out', kind: 'expense', parent_id: null },
  { id: 'pot', name: 'Savings', kind: 'expense', is_savings: true, parent_id: null },
  { id: 'salary', name: 'Salary', kind: 'income', parent_id: null },
];
const catById = new Map(CATEGORIES.map((c) => [c.id, c]));
const tx = (id, category_id, amount, occurred_at) => ({ id, category_id, amount, kind: amount < 0 ? 'expense' : 'income', occurred_at, is_shared: true });

describe('occurrencesInMonth', () => {
  it('lists the due dates in the month, up to the last one', () => {
    const weekly = { next_due_date: '2026-11-02', cadence: 'weekly' };
    expect(occurrencesInMonth(weekly, 2026, 11).map((d) => d.getDate())).toEqual([2, 9, 16, 23, 30]);
    expect(occurrencesInMonth({ ...weekly, ends_on: '2026-11-10' }, 2026, 11).map((d) => d.getDate())).toEqual([2, 9]);
    expect(occurrencesInMonth({ next_due_date: '2026-01-25', cadence: 'monthly' }, 2026, 11).map((d) => d.getDate())).toEqual([25]);
  });
});

describe('billsInMonth', () => {
  const recurring = [
    { id: 'r1', name: 'Rent', category_id: 'rent', amount: -5000, next_due_date: '2026-01-01', cadence: 'monthly', is_shared: true },
    { id: 'r2', name: 'Gym', category_id: 'fun', amount: -300, next_due_date: '2026-01-20', cadence: 'monthly', is_shared: true },
    { id: 'r3', name: 'Groceries box', category_id: 'food', amount: -400, next_due_date: '2026-01-25', cadence: 'monthly', is_shared: true },
    { id: 'r4', name: 'Pay', category_id: 'salary', amount: 20000, next_due_date: '2026-01-28', cadence: 'monthly', is_shared: true },
  ];
  const transactions = [tx('t1', 'rent', -5000, '2026-11-01')];

  it('splits the budgeted groups’ bills into paid and still to come', () => {
    const bills = billsInMonth({ recurring, transactions, groupIds: new Set(['home', 'food']), catById, year: 2026, month: 11, now: NOW });
    expect(bills.paid).toBe(5000);
    expect(bills.toCome).toBe(400);
    expect(bills.items.map((i) => i.name)).toEqual(['Groceries box']);
  });
});

describe('monthOutlook', () => {
  const pace = monthPace(2026, 11, NOW); // day 16 of 30

  it('sets the bills still to come aside before the safe amount a day', () => {
    const o = monthOutlook({ spent: 6000, limit: 9000, pace, bills: { paid: 5000, toCome: 400 } });
    expect(o.left).toBe(3000);
    expect(o.daysLeft).toBe(15);
    expect(o.perDay).toBeCloseTo(2600 / 15, 6);
  });

  it('carries the day-to-day spending at its rate, adding the bills to come', () => {
    const o = monthOutlook({ spent: 6000, limit: 9000, pace, bills: { paid: 5000, toCome: 400 } });
    // 1,000 day to day in 16 days, carried over 14 more.
    expect(o.forecast).toBeCloseTo(6000 + 400 + (1000 / 16) * 14, 6);
    expect(o.overBy).toBe(0);
  });

  it('says nothing is safe once the bills take what is left', () => {
    const o = monthOutlook({ spent: 8800, limit: 9000, pace, bills: { paid: 5000, toCome: 400 } });
    expect(o.perDay).toBe(0);
    expect(o.overBy).toBeGreaterThan(0);
  });

  it('waits a third of the month for the forecast, and has nothing for another month', () => {
    const early = monthPace(2026, 11, new Date(2026, 10, 4, 12));
    expect(monthOutlook({ spent: 100, limit: 9000, pace: early, bills: { paid: 0, toCome: 0 } }).forecast).toBeNull();
    expect(monthOutlook({ spent: 100, limit: 9000, pace: monthPace(2026, 10, NOW), bills: { paid: 0, toCome: 0 } })).toBeNull();
  });
});

describe('trackRecord', () => {
  it('reads each earlier month with a budget, newest first, and counts those within it', () => {
    const budgets = [
      { category_id: 'food', year: 2026, month: 10, amount: 1000 },
      { category_id: 'food', year: 2026, month: 9, amount: 1000 },
      { category_id: 'pot', year: 2026, month: 8, amount: 500 },
    ];
    const transactions = [tx('a', 'food', -900, '2026-10-05'), tx('b', 'food', -1200, '2026-09-05')];
    const r = trackRecord({ budgets, categories: CATEGORIES, transactions, year: 2026, month: 11, now: NOW });
    expect(r.months.map((m) => [m.month, m.spent, m.within])).toEqual([
      [10, 900, true],
      [9, 1200, false],
    ]);
    expect(r.within).toBe(1);
  });
});

describe('notBudgeted', () => {
  it('offers the groups spent in most months that have no budget, largest first', () => {
    const budgets = [{ category_id: 'rent', year: 2026, month: 11, amount: 5000 }];
    const transactions = [
      tx('a', 'food', -1500, '2026-10-05'),
      tx('b', 'food', -1300, '2026-09-05'),
      tx('c', 'fun', -60, '2026-10-06'),
      tx('d', 'rent', -5000, '2026-10-01'),
      tx('e', 'pot', -2000, '2026-10-02'),
      tx('f', 'food', -200, '2026-11-03'),
    ];
    const rows = notBudgeted({ budgets, categories: CATEGORIES, transactions, year: 2026, month: 11, now: NOW });
    expect(rows).toEqual([{ categoryId: 'food', name: 'Food', usual: 1400, spent: 200 }]);
  });
});

describe('suggestedLimit', () => {
  it('rounds the usual month up to the next 50', () => {
    expect(suggestedLimit(1401)).toBe(1450);
    expect(suggestedLimit(1400)).toBe(1400);
  });
});
