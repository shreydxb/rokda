import { describe, expect, it } from 'vitest';
import { billFromSubscription, findSubscriptions, yearlyTotal } from './subscriptions';

const NOW = new Date(2026, 11, 12, 12); // 12 December 2026
let seq = 0;
const charge = (merchant, amount, occurred_at, extra = {}) => ({ id: `t${(seq += 1)}`, merchant, amount: -amount, kind: 'expense', occurred_at, is_shared: true, account_id: 'card', category_id: 'subs', ...extra });
const monthly = (merchant, amount, months, day = 5, extra = {}) => months.map((m) => charge(merchant, amount, `2026-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`, extra));

describe('findSubscriptions', () => {
  it('finds a merchant charged monthly for about the same amount', () => {
    const transactions = monthly('STREAMING CO DUBAI ARE', 39, [9, 10, 11, 12]);
    const [s] = findSubscriptions({ transactions, now: NOW });
    expect(s).toMatchObject({ name: 'STREAMING CO DUBAI ARE', merchantKey: 'streaming', cadence: 'monthly', amount: 39, yearly: 468, count: 4, stopped: false, priceChange: null, categoryId: 'subs', accountId: 'card', isShared: true });
    expect(s.next).toEqual(new Date(2027, 0, 5));
  });

  it('needs three charges at a steady rhythm, or two a year apart', () => {
    expect(findSubscriptions({ transactions: monthly('Gym', 300, [11, 12]), now: NOW })).toEqual([]);
    // Uneven gaps are shopping, not a subscription.
    const uneven = [charge('Grocer', 100, '2026-10-01'), charge('Grocer', 100, '2026-10-09'), charge('Grocer', 100, '2026-11-20')];
    expect(findSubscriptions({ transactions: uneven, now: NOW })).toEqual([]);
    const yearly = [charge('Domain host', 60, '2025-12-01'), charge('Domain host', 60, '2026-12-02')];
    expect(findSubscriptions({ transactions: yearly, now: NOW })[0]).toMatchObject({ cadence: 'yearly', yearly: 60 });
  });

  it('tells two subscriptions from one company apart by amount, and keeps a price rise in one', () => {
    const transactions = [...monthly('App store', 10, [9, 10, 11, 12]), ...monthly('App store', 40, [8, 9, 10], 20), charge('App store', 45, '2026-11-20')];
    const found = findSubscriptions({ transactions, now: NOW });
    expect(found.map((s) => [s.amount, s.cadence])).toEqual([
      [45, 'monthly'],
      [10, 'monthly'],
    ]);
    expect(found[0].priceChange).toEqual({ from: 40, to: 45, on: new Date(2026, 10, 20) });
    expect(new Set(found.map((s) => s.key)).size).toBe(2);
  });

  it('leaves out what is already a bill, what was dismissed, transfers and refunds', () => {
    const transactions = [...monthly('Gym Club', 300, [9, 10, 11, 12]), ...monthly('Music', 20, [9, 10, 11, 12]), ...monthly('Savings', 1000, [9, 10, 11, 12], 1, { kind: 'transfer' })];
    const recurring = [{ id: 'r', name: 'Gym', amount: -300, category_id: 'other' }];
    expect(findSubscriptions({ transactions, recurring, dismissed: new Set(['music']), now: NOW })).toEqual([]);
    // About the same amount in the same category is the same bill too.
    expect(findSubscriptions({ transactions: monthly('Music', 20, [9, 10, 11, 12]), recurring: [{ name: 'Spotify', amount: -21, category_id: 'subs' }], now: NOW })).toEqual([]);
  });

  it('says one has stopped after two missed charges, and drops one gone three back', () => {
    const stopped = findSubscriptions({ transactions: monthly('Old app', 15, [5, 6, 7, 8]), now: NOW });
    expect(stopped).toEqual([]);
    const missedTwo = findSubscriptions({ transactions: monthly('Old app', 15, [7, 8, 9, 10], 1), now: NOW });
    expect(missedTwo[0].stopped).toBe(true);
    const missedOne = findSubscriptions({ transactions: monthly('New app', 15, [8, 9, 10, 11], 1), now: NOW });
    expect(missedOne[0].stopped).toBe(false);
  });

  it('counts a person’s part of a shared charge in their own view', () => {
    const transactions = monthly('Internet', 400, [9, 10, 11, 12], 5, { split_ratio: 0.5 });
    const [s] = findSubscriptions({ transactions, scopeMemberId: 'me', now: NOW });
    expect(s.amount).toBeLessThanOrEqual(400);
  });
});

describe('yearlyTotal', () => {
  it('adds up what the running ones cost a year', () => {
    expect(yearlyTotal([{ yearly: 468, stopped: false }, { yearly: 180, stopped: true }, { yearly: 60, stopped: false }])).toBe(528);
  });
});

describe('billFromSubscription', () => {
  it('offers the bill with its next date rolled on to today or later', () => {
    const [s] = findSubscriptions({ transactions: monthly('Streaming', 39, [8, 9, 10, 11], 5), now: NOW });
    expect(billFromSubscription(s, NOW)).toEqual({ name: 'Streaming', amount: 39, cadence: 'monthly', next_due_date: '2027-01-05', category_id: 'subs', account_id: 'card', owner: 'shared' });
  });
});
