import { describe, expect, it } from 'vitest';
import { dayAmounts, dayRows, monthEnd, shops, twelveMonths, whyDifferent } from './spending';
import { monthByDay } from './monthByDay';

const CATS = [
  { id: 'food', name: 'Food', parent_id: null },
  { id: 'groc', name: 'Groceries', parent_id: 'food' },
  { id: 'dine', name: 'Dining out', parent_id: 'food' },
  { id: 'home', name: 'Housing', parent_id: null },
];
const NOW = new Date(2026, 11, 15, 10);
let n = 0;
const row = (occurred_at, amount, category_id, x = {}) => ({ id: `t${(n += 1)}`, occurred_at, amount, category_id, kind: 'expense', is_shared: true, merchant: 'Shop', ...x });
const ROWS = [
  row('2026-12-03', -100, 'groc', { merchant: 'Carrefour' }),
  row('2026-12-03', -40, 'dine', { merchant: 'Cafe' }),
  row('2026-12-10', -60, 'groc', { merchant: 'CARREFOUR ' }),
  row('2026-12-11', 20, 'groc', { kind: 'refund', merchant: 'Carrefour' }),
  row('2026-12-12', -15, null, { merchant: null }),
  row('2026-12-20', -500, 'home', { merchant: 'Later' }),
  row('2026-11-05', -200, 'groc', { merchant: 'Carrefour' }),
  row('2026-11-06', -1000, 'home', { merchant: 'Landlord' }),
  row('2026-01-06', -70, 'dine', { merchant: 'Old cafe' }),
  row('2025-12-06', -999, 'dine', { merchant: 'Too old' }),
  row('2026-12-01', 5000, null, { kind: 'income', merchant: 'Employer' }),
  row('2026-12-02', -300, null, { kind: 'transfer', merchant: 'Move' }),
];
const args = { transactions: ROWS, categories: CATS, now: NOW };

describe('twelveMonths', () => {
  it('gives twelve months up to the one asked for, each by group, with nothing dated ahead', () => {
    const months = twelveMonths({ ...args, year: 2026, month: 12 });
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ year: 2026, month: 1, total: 70 });
    const dec = months[11];
    expect(dec).toMatchObject({ year: 2026, month: 12, total: 195, running: true });
    expect(dec.groups.get('food')).toBe(180);
    expect(dec.groups.get('none')).toBe(15);
    expect(dec.groups.has('home')).toBe(false);
  });
  it('adds up to the figure the month by day gives', () => {
    const nov = twelveMonths({ ...args, year: 2026, month: 12 })[10];
    expect(nov.total).toBe(monthByDay({ ...args, now: monthEnd(2026, 11, NOW) }).spent);
  });
  it("counts one person's share", () => {
    expect(twelveMonths({ ...args, scopeMemberId: 'me', year: 2026, month: 12 })[11].total).toBe(97.5);
  });
});

describe('monthEnd', () => {
  it('is today in the running month and the last day of any before it', () => {
    expect(monthEnd(2026, 12, NOW)).toBe(NOW);
    const nov = monthEnd(2026, 11, NOW);
    expect([nov.getMonth() + 1, nov.getDate()]).toEqual([11, 30]);
  });
});

describe('dayAmounts', () => {
  it('turns a running line into what each day spent, and says what a strong day is', () => {
    const { days, strong, most, none } = dayAmounts([0, 0, 140, 140, 200, 180, 195]);
    expect(days).toEqual([0, 0, 140, 0, 60, -20, 15]);
    // Three times the middle spending day (15, 60, 140).
    expect(strong).toBe(180);
    expect(most).toEqual({ day: 3, amount: 140 });
    expect(none).toBe(3);
  });
  it('has no strong day when nothing was spent', () => {
    expect(dayAmounts([0, 0])).toMatchObject({ strong: 0, most: null, none: 2 });
  });
});

describe('dayRows', () => {
  it("lists a day's spending in the group, biggest first, each at its amount there", () => {
    const split = row('2026-12-04', -90, null, { is_split: true, transaction_splits: [{ category_id: 'groc', amount: -50 }, { category_id: 'home', amount: -40 }] });
    const all = dayRows({ ...args, year: 2026, month: 12, day: 3 });
    expect(all.map((r) => r.amount)).toEqual([100, 40]);
    const food = dayRows({ ...args, transactions: [...ROWS, split], year: 2026, month: 12, day: 4, group: 'food' });
    expect(food.map((r) => [r.t.id, r.amount])).toEqual([[split.id, 50]]);
    expect(dayRows({ ...args, year: 2026, month: 12, day: 12, group: 'none' })).toHaveLength(1);
  });
  it('gives money back as less than nothing', () => {
    expect(dayRows({ ...args, year: 2026, month: 12, day: 11 })[0].amount).toBe(-20);
  });
});

describe('shops', () => {
  const dec = { from: '2026-12-01', to: '2026-12-31' };
  it('adds one shop up however it was typed, net of refunds, with its group', () => {
    const list = shops({ ...args, ...dec });
    expect(list[0]).toMatchObject({ name: 'Carrefour', total: 140, count: 2, group: 'food' });
    expect(list[1]).toMatchObject({ name: 'Cafe', total: 40, count: 1 });
    expect(list[2]).toMatchObject({ name: 'No shop named', total: 15, unnamed: true });
    expect(list).toHaveLength(3);
  });
  it('keeps to one group, a split record at its lines there', () => {
    const split = row('2026-12-04', -90, null, { merchant: 'Mall', is_split: true, transaction_splits: [{ category_id: 'groc', amount: -50 }, { category_id: 'home', amount: -40 }] });
    const list = shops({ ...args, transactions: [...ROWS, split], ...dec, group: 'home' });
    expect(list).toEqual([expect.objectContaining({ name: 'Mall', total: 40, count: 1, group: 'home' })]);
  });
  it('leaves out a shop that gave back all it took', () => {
    const rows = [row('2026-12-03', -100, 'groc', { merchant: 'A' }), row('2026-12-04', 100, 'groc', { merchant: 'A', kind: 'refund' })];
    expect(shops({ ...args, transactions: rows, ...dec })).toEqual([]);
  });
});

describe('whyDifferent', () => {
  const month = (gap, groups) => ({ spent: 1000 + gap, usualByNow: 1000, groups: groups.map(([name, spent, usualByNow]) => ({ id: name, name, spent, usualByNow })) });
  it('names up to two groups pulling the way the month went, biggest first', () => {
    const why = whyDifferent(month(600, [['Travel', 700, 100], ['Food', 300, 220], ['Home', 100, 200], ['Fuel', 130, 100]]));
    expect(why.map((g) => [g.name, g.gap])).toEqual([['Travel', 600], ['Food', 80]]);
  });
  it('says nothing on a usual month, or with nothing to compare', () => {
    expect(whyDifferent(month(20, [['Travel', 700, 100]]))).toEqual([]);
    expect(whyDifferent({ spent: 10, usualByNow: null, groups: [] })).toEqual([]);
  });
});
