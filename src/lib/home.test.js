import { describe, expect, it } from 'vitest';
import { categoryLook } from './categoryLook';
import { monthByDay } from './monthByDay';
import { monthActualsByCategory, rollupActualsByGroup } from './budget';
import { cashAhead } from './cashAhead';
import { byMonth, changeAcross, dailyNetWorth, lastDays, onDays, recordedDays } from './netWorthDays';
import { madeOf } from './madeOf';
import { homeStory } from './homeStory';
import { netWorthSummary } from '../screens/overviewMath';

const CATS = [
  { id: 'food', name: 'Food & Dining', kind: 'expense', parent_id: null },
  { id: 'groc', name: 'Groceries', kind: 'expense', parent_id: 'food' },
  { id: 'taxi', name: 'Taxi', kind: 'expense', parent_id: null },
];
let n = 0;
const tx = (occurred_at, amount, category_id, over = {}) => ({ id: `t${(n += 1)}`, occurred_at, amount, category_id, kind: amount > 0 ? 'income' : 'expense', is_shared: true, ...over });
const NOW = new Date(2027, 1, 10, 12);

describe('categoryLook', () => {
  it('gives a group one look, whatever it is spent on', () => {
    expect(categoryLook('Food & Dining')).toEqual({ icon: 'food', colour: 'k2' });
    expect(categoryLook('Transport').colour).toBe('k1');
    expect(categoryLook('Personal Care').icon).toBe('spark');
    expect(categoryLook('Something new')).toEqual({ icon: 'tag', colour: 'k0' });
    expect(categoryLook(null).icon).toBe('tag');
  });
});

describe('monthByDay', () => {
  const rows = [
    // January: 100 on the 5th and 200 on the 31st. December: 300 on the 5th.
    tx('2027-01-05', -100, 'groc'), tx('2027-01-31', -200, 'taxi'), tx('2026-12-05', -300, 'groc'),
    tx('2027-02-02', -50, 'groc'), tx('2027-02-04', -30, 'food'), tx('2027-02-05', 20, 'groc', { kind: 'refund' }), tx('2027-02-06', -40, null),
    tx('2027-02-20', -999, 'taxi'), // planned, not spent
    tx('2027-02-03', -500, null, { kind: 'transfer' }), tx('2027-02-01', 9000, null),
  ];
  const m = monthByDay({ transactions: rows, categories: CATS, now: NOW });

  it('runs to today, net of refunds, without transfers, pay or what is planned', () => {
    expect(m.line).toHaveLength(10);
    expect(m.line[1]).toBe(50);
    expect(m.spent).toBe(100);
  });
  it('adds a subcategory to its group, and agrees with Budget', () => {
    const food = m.groups.find((g) => g.id === 'food');
    expect(food.spent).toBe(60);
    expect(food.spent).toBe(rollupActualsByGroup(monthActualsByCategory(rows, 2027, 2, null, NOW), CATS).get('food'));
    expect(m.groups.map((g) => g.name)).toEqual(['Food & Dining', 'Uncategorised', 'Taxi']);
    expect(m.groups.reduce((s, g) => s + g.spent, 0)).toBe(m.spent);
  });
  it('averages the usual month by day, a longer month’s last days included', () => {
    expect(m.monthsUsed).toBe(2);
    expect(m.usualByNow).toBe(200);
    expect(m.usual).toHaveLength(28);
    // February's last day carries January's 31st too.
    expect(m.usualMonth).toBe(300);
  });
  it('has no usual with no finished month', () => {
    const first = monthByDay({ transactions: [tx('2027-02-02', -50, 'groc')], categories: CATS, now: NOW });
    expect(first).toMatchObject({ usual: null, usualByNow: null, spent: 50, monthsUsed: 0 });
  });
  it('counts one person’s half of what is shared', () => {
    expect(monthByDay({ transactions: rows, categories: CATS, scopeMemberId: 'm1', now: NOW }).spent).toBe(50);
  });
});

describe('cashAhead', () => {
  const accounts = [
    { id: 'bank', type: 'checking' }, { id: 'save', type: 'savings' }, { id: 'loan', type: 'loan' },
    { id: 'card', name: 'Blue card', type: 'credit_card', currency: 'AED', balance: 700, balance_aed: 700, due_day: 20 },
    { id: 'card2', name: 'Red card', type: 'credit_card', currency: 'AED', balance: 300, balance_aed: 300, due_day: 25 },
  ];
  const item = (name, day, amount, over = {}) => ({ occurrenceKey: name, name, dueDate: new Date(2027, 1, day), amount, account_id: 'bank', ...over });
  const run = (items, over = {}) => cashAhead({ items, accounts, cash: 1000, now: NOW, ...over });

  it('steps down with bills and cards and up with pay, and finds the lowest day', () => {
    const r = run([item('Rent', 12, -600), item('Salary', 28, 5000)]);
    expect(r.line[0]).toBe(1000);
    expect(r.line[2]).toBe(400);
    expect(r.low).toEqual({ day: 15, value: -600 });
    expect(r.line[30]).toBe(4400);
    expect(r.events.map((e) => e.name)).toEqual(['Rent', 'Blue card', 'Red card', 'Salary']);
  });
  it('counts each payment once', () => {
    const r = run([
      item('Streaming on the card', 12, -50, { account_id: 'card' }),
      item('To savings', 12, -400, { transfer_to_account_id: 'save' }),
      item('Pay the blue card', 19, -700, { transfer_to_account_id: 'card' }),
      item('Loan', 13, -100, { transfer_to_account_id: 'loan' }),
    ]);
    expect(r.events.map((e) => e.name)).toEqual(['Loan', 'Pay the blue card', 'Red card']);
    expect(r.line[30]).toBe(-100);
  });
  it('counts pay whatever account it is set up with', () => {
    expect(run([item('Salary', 15, 5000, { account_id: 'card' }), item('Salary 2', 16, 100, { account_id: null })]).line[6]).toBe(6100);
  });
  it('says when a card has no dirham value, rather than leaving it out in silence', () => {
    expect(run([], { accounts: [{ id: 'x', type: 'credit_card', currency: 'EUR', balance: 90, balance_aed: null, due_day: 20 }] })).toMatchObject({ unknown: 1, events: [] });
  });
});

describe('net worth by day', () => {
  const rows = [{ day: '2027-02-09', assets: 1100, liabilities: 100 }, { day: '2027-01-01', assets: 900, liabilities: 100 }, { day: '2027-02-10', assets: 1, liabilities: 0 }];
  const live = { netWorth: 1300, assets: 1400, liabilities: 100 };
  const points = dailyNetWorth(recordedDays(rows), live, NOW);
  it('ends on today’s live figure, never on tonight’s record of it', () => {
    expect(points.map((p) => [p.key, p.value])).toEqual([['2027-01-01', 800], ['2027-02-09', 1000], ['2027-02-10', 1300]]);
  });
  it('says the change over the days shown, and since when', () => {
    expect(changeAcross(points)).toEqual({ absolute: 500, pct: 0.625, since: '1 Jan' });
    expect(changeAcross(lastDays(points, 30))).toMatchObject({ absolute: 300, since: '9 Feb' });
    // Nothing recorded in the days asked for: the last record before them.
    expect(changeAcross(lastDays(points, 0.5))).toMatchObject({ since: '9 Feb' });
    expect(changeAcross(points.slice(-1))).toBeNull();
  });
  it('joins the months closed before the nights began, a night winning its own day', () => {
    const records = recordedDays(
      [{ day: '2026-12-31', assets: 50, liabilities: 0, parts: { accounts: { checking: 10, savings: 5, investment: 7, broker_funds: 3, credit_card: 2 }, holdings: { us_equity: 20, commodity: 5 } }, created_at: '2026-12-31T19:50:00Z' }],
      // A closed month is stored under its first day.
      [{ snapshot_date: '2026-11-01', assets: 40, liabilities: 0, parts: { cash: 40 } }, { snapshot_date: '2026-12-01', assets: 49, liabilities: 0, parts: null }],
    );
    expect(records.map((r) => [r.day, r.assets])).toEqual([['2026-11-30', 40], ['2026-12-31', 50]]);
    // A night's parts in the groups a closed month keeps.
    expect(records[1].parts).toEqual({ cash: 15, schemes: 7, investments: 28, cards: 2 });
    expect(records[0].parts).toEqual({ cash: 40 });
    // A day of another year says which.
    expect(dailyNetWorth(records, live, NOW).map((p) => p.label)).toEqual(['30 Nov 2026', '31 Dec 2026', 'Today']);
  });
  it('gives the last record of each month, today first', () => {
    const rows3 = ['2027-01-05', '2027-01-31', '2027-02-03'].map((day, i) => ({ day, assets: i, liabilities: 0 }));
    expect(byMonth(dailyNetWorth(recordedDays(rows3), live, NOW)).map((p) => p.key)).toEqual(['2027-02-10', '2027-02-03', '2027-01-31']);
  });
  it('lays the points out a day apart, and finds the recorded day for one picked', () => {
    const line = onDays(points);
    expect(line.count).toBe(41);
    expect(line.values.filter((v) => v !== null)).toEqual([800, 1000, 1300]);
    expect(line.near(39)).toBe(39);
    expect(line.near(10)).toBe(0);
    expect(line.near(30)).toBe(39);
    // The arrow keys go on to the next one recorded, not back to where they were.
    expect(line.near(1, 0)).toBe(39);
    expect(line.near(38, 39)).toBe(0);
    expect(line.near(null)).toBeNull();
    expect(line.ticks[0].label).toBe('1 Jan');
    expect(line.ticks.at(-1)).toEqual({ i: 40, label: 'Today' });  });
});

describe('madeOf', () => {
  it('adds up to the assets in net worth', () => {
    const a = (id, type, balance_aed, over = {}) => ({ id, type, currency: 'AED', balance: balance_aed, balance_aed, is_shared: true, archived_at: null, ...over });
    const h = (asset_class, value_aed, over = {}) => ({ id: asset_class, asset_class, value_aed, is_shared: true, priced_at: '2027-02-01', ...over });
    const accounts = [a('1', 'checking', 500), a('2', 'fd', 300), a('3', 'investment', 200, { scheme: 'ppf' }), a('4', 'broker_funds', 50), a('5', 'credit_card', 900), a('6', 'cash', 70, { archived_at: '2026-01-01' }), a('7', 'other', 40)];
    const holdings = [h('us_equity', 1000), h('india_mf', 400), h('commodity', 100), h('crypto', 20), h('uae_equity', 5, { priced_at: null })];
    const parts = madeOf(accounts, holdings);
    expect(parts.map((p) => [p.id, p.value])).toEqual([['cash', 500], ['world', 1000], ['india', 400], ['deposits', 500], ['gold', 100], ['broker', 50], ['other', 60]]);
    expect(parts.reduce((s, p) => s + p.value, 0)).toBe(netWorthSummary(accounts, null, holdings).assets);
  });
});

describe('homeStory', () => {
  const money = { code: 'AED', fmt: (v) => Math.round(v).toLocaleString('en-US') };
  const say = (month, over = {}) => {
    const s = homeStory({ month, now: NOW, money, ...over });
    return `${s.before}${s.figure ?? ''}${s.after}`;
  };
  it.each([
    [{ spent: 800, usualByNow: 1000 }, 'You’ve spent AED 200 less than usual this February'],
    [{ spent: 1500, usualByNow: 1000 }, 'You’ve spent AED 500 more than usual this February'],
    [{ spent: 1020, usualByNow: 1000 }, 'February is right on your usual pace'],
    [{ spent: 70, usualByNow: null }, 'February so far: AED 70 spent'],
    [{ spent: 0, usualByNow: 1000 }, 'Nothing recorded for February yet'],
  ])('%o', (month, words) => expect(say(month)).toBe(words));
  it('starts a month on a clean page, and never says nothing was spent when the records didn’t load', () => {
    expect(say({ spent: 0, usualByNow: 0 }, { now: new Date(2027, 0, 1, 9) })).toBe('A clean page for January');
    expect(say({ spent: 0, usualByNow: 0 }, { unread: true })).toBe('Couldn’t load your records');
  });
});
