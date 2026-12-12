import { describe, expect, it } from 'vitest';
import { averageRate, cashFlow, monthlyFlow, NAMED_GROUPS } from './cashFlow';

const NOW = new Date(2026, 10, 16, 12); // 16 November 2026
const CATEGORIES = [
  { id: 'home', name: 'Home', kind: 'expense', parent_id: null },
  { id: 'rent', name: 'Rent', kind: 'expense', parent_id: 'home' },
  { id: 'food', name: 'Food', kind: 'expense', parent_id: null },
  { id: 'fun', name: 'Going out', kind: 'expense', parent_id: null },
  { id: 'pot', name: 'Savings', kind: 'expense', is_savings: true, parent_id: null },
  { id: 'sip', name: 'Monthly SIP', kind: 'expense', parent_id: 'pot' },
  { id: 'salary', name: 'Salary', kind: 'income', parent_id: null },
  { id: 'divs', name: 'Dividends', kind: 'income', parent_id: null },
];
const tx = (id, category_id, amount, occurred_at, extra = {}) => ({ id, category_id, amount, kind: amount < 0 ? 'expense' : 'income', occurred_at, is_shared: true, ...extra });
const NOV = { start: new Date(2026, 10, 1), end: new Date(2026, 11, 1), now: NOW };

describe('cashFlow', () => {
  it('splits a month into where it came from and where it went', () => {
    const f = cashFlow(
      [
        tx('a', 'salary', 10000, '2026-11-01'),
        tx('b', 'divs', 500, '2026-11-05'),
        tx('c', 'rent', -4000, '2026-11-02'),
        tx('d', 'food', -1500, '2026-11-08'),
        tx('e', 'sip', -2000, '2026-11-03'),
        tx('f', null, -300, '2026-11-09'),
      ],
      CATEGORIES,
      NOV,
    );
    expect(f.income).toBe(10500);
    expect(f.spent).toBe(5800);
    expect(f.putAway).toBe(2000);
    expect(f.spend).toBe(7800);
    expect(f.kept).toBe(2700);
    expect(f.rate).toBeCloseTo(2700 / 10500);
    expect(f.sources.map((s) => [s.name, s.amount])).toEqual([
      ['Salary', 10000],
      ['Dividends', 500],
    ]);
    // A subcategory counts under its group; savings and kept come last.
    expect(f.uses.map((u) => [u.name, u.amount])).toEqual([
      ['Home', 4000],
      ['Food', 1500],
      ['Uncategorised', 300],
      ['Savings', 2000],
      ['Kept', 2700],
    ]);
    // Both sides add up to the same total.
    const left = f.sources.reduce((s, x) => s + x.amount, 0) + f.fromReserves;
    const right = f.uses.reduce((s, x) => s + x.amount, 0);
    expect(left).toBe(right);
  });

  it('leaves out transfers, nets refunds, splits lines and skips what is still to come', () => {
    const f = cashFlow(
      [
        tx('a', 'salary', 8000, '2026-11-01'),
        tx('t1', null, -1000, '2026-11-02', { kind: 'transfer' }),
        tx('t2', null, 1000, '2026-11-02', { kind: 'transfer' }),
        tx('b', 'fun', -600, '2026-11-03'),
        tx('r', 'fun', 100, '2026-11-04', { kind: 'refund' }),
        tx('s', null, -500, '2026-11-05', { is_split: true, transaction_splits: [{ category_id: 'food', amount: -400 }, { category_id: 'rent', amount: -100 }] }),
        tx('later', 'food', -900, '2026-11-28'),
        tx('oct', 'food', -900, '2026-10-28'),
      ],
      CATEGORIES,
      NOV,
    );
    expect(f.income).toBe(8000);
    expect(f.uses.map((u) => [u.name, u.amount])).toEqual([
      ['Going out', 500],
      ['Food', 400],
      ['Home', 100],
      ['Kept', 7000],
    ]);
  });

  it('draws spending beyond income as coming from reserves', () => {
    const f = cashFlow([tx('a', 'salary', 1000, '2026-11-01'), tx('b', 'rent', -1500, '2026-11-02')], CATEGORIES, NOV);
    expect(f.kept).toBe(-500);
    expect(f.fromReserves).toBe(500);
    expect(f.uses.map((u) => u.name)).toEqual(['Home']);
  });

  it('has no rate without income', () => {
    const f = cashFlow([tx('b', 'rent', -1500, '2026-11-02')], CATEGORIES, NOV);
    expect(f.rate).toBeNull();
    expect(f.hasData).toBe(true);
    expect(cashFlow([], CATEGORIES, NOV).hasData).toBe(false);
  });

  it('names the biggest groups and gathers the rest', () => {
    const many = Array.from({ length: NAMED_GROUPS + 2 }, (_, i) => ({ id: `g${i}`, name: `Group ${i}`, kind: 'expense', parent_id: null }));
    const rows = many.map((c, i) => tx(`x${i}`, c.id, -(1000 - i * 10), '2026-11-03'));
    const f = cashFlow(rows, many, NOV);
    expect(f.uses).toHaveLength(NAMED_GROUPS + 1);
    const rest = f.uses.at(-1);
    expect(rest.name).toBe('Everything else');
    expect(rest.amount).toBe(940 + 930);
    expect(rest.groups.map((g) => g.name)).toEqual([`Group ${NAMED_GROUPS}`, `Group ${NAMED_GROUPS + 1}`]);
  });

  it('keeps a group whose refunds outweighed it out of the flow, and says how much', () => {
    const f = cashFlow([tx('a', 'salary', 1000, '2026-11-01'), tx('r', 'fun', 200, '2026-11-02', { kind: 'refund' })], CATEGORIES, NOV);
    expect(f.uses.map((u) => u.name)).toEqual(['Kept']);
    expect(f.hiddenRefunds).toBe(200);
    expect(f.kept).toBe(1200);
  });

  it('follows the scope: a partner sees shared records and their own', () => {
    const rows = [tx('a', 'salary', 5000, '2026-11-01', { is_shared: false, owner_member_id: 'me' }), tx('b', 'salary', 7000, '2026-11-01', { is_shared: false, owner_member_id: 'partner' })];
    expect(cashFlow(rows, CATEGORIES, { ...NOV, scopeMemberId: 'me' }).income).toBe(5000);
    expect(cashFlow(rows, CATEGORIES, NOV).income).toBe(12000);
  });
});

describe('monthlyFlow and averageRate', () => {
  const rows = [
    tx('s9', 'salary', 10000, '2026-09-01'),
    tx('r9', 'rent', -6000, '2026-09-02'),
    tx('s10', 'salary', 20000, '2026-10-01'),
    tx('r10', 'rent', -6000, '2026-10-02'),
    tx('s11', 'salary', 10000, '2026-11-01'),
    tx('r11', 'rent', -9000, '2026-11-02'),
  ];

  it('runs month by month and leaves the future off', () => {
    const months = monthlyFlow(rows, CATEGORIES, { year: 2026, month: 12, count: 4, now: NOW });
    expect(months.map((m) => [m.month, m.income, m.kept])).toEqual([
      [9, 10000, 4000],
      [10, 20000, 14000],
      [11, 10000, 1000],
    ]);
    expect(months.map((m) => m.running)).toEqual([false, false, true]);
  });

  it('weighs the rate by income and leaves the running month out', () => {
    const avg = averageRate(monthlyFlow(rows, CATEGORIES, { year: 2026, month: 11, count: 3, now: NOW }));
    expect(avg.months).toBe(2);
    expect(avg.rate).toBeCloseTo(18000 / 30000);
    expect(averageRate([])).toBeNull();
  });
});
