import { describe, expect, it } from 'vitest';
import { debtToAssets, lastSnapshotWithParts, liquidity, netWorthParts, nextMilestone, storedParts, whatChanged } from './netWorthInsights';
import { netWorthSummary } from '../screens/overviewMath';

const acct = (over) => ({ id: over.name, currency: 'AED', is_shared: true, archived_at: null, ...over });
const ACCOUNTS = [
  acct({ name: 'Current', type: 'checking', balance: 20000 }),
  acct({ name: 'Savings', type: 'savings', balance: 30000 }),
  acct({ name: 'Deposit', type: 'fd', balance: 50000 }),
  acct({ name: 'Scheme', type: 'investment', balance: 40000 }),
  acct({ name: 'Broker', type: 'broker_funds', balance: 5000 }),
  acct({ name: 'Bank card', type: 'credit_card', balance: 8000 }),
  acct({ name: 'Car loan', type: 'loan', balance: 60000 }),
  acct({ name: 'Abroad', type: 'savings', currency: 'INR', balance: 100000 }),
  acct({ name: 'Old', type: 'savings', balance: 999, archived_at: '2026-01-01' }),
];
const HOLDINGS = [
  { name: 'Index fund', is_shared: true, value_aed: 25000, priced_at: '2026-12-01' },
  { name: 'New fund', is_shared: true, value_aed: 0, priced_at: null },
];

describe('netWorthParts', () => {
  it('splits the total into groups that add up to it, leaving out what the total leaves out', () => {
    const parts = netWorthParts(ACCOUNTS, HOLDINGS);
    expect(parts).toEqual({ cash: 50000, deposits: 50000, investments: 30000, schemes: 40000, other: 0, cards: 8000, loans: 60000 });
    const summary = netWorthSummary(ACCOUNTS, null, HOLDINGS);
    expect(parts.cash + parts.deposits + parts.investments + parts.schemes + parts.other).toBe(summary.assets);
    expect(parts.cards + parts.loans).toBe(summary.liabilities);
  });

  it('counts a person’s share in their own view', () => {
    const mine = [acct({ name: 'Mine', type: 'checking', balance: 1000, is_shared: false, owner_member_id: 'me' }), acct({ name: 'Joint', type: 'checking', balance: 1000 })];
    expect(netWorthParts(mine, [], 'me').cash).toBe(netWorthSummary(mine, 'me', []).assets);
  });
});

describe('storedParts', () => {
  it('keeps the groups that hold something, to the fils', () => {
    expect(storedParts({ cash: 100.456, deposits: 0, cards: 20 })).toEqual({ cash: 100.46, cards: 20 });
  });
});

describe('lastSnapshotWithParts', () => {
  it('takes the latest closed month that remembers its parts', () => {
    const rows = [
      { snapshot_date: '2026-09-01', parts: { cash: 1 } },
      { snapshot_date: '2026-11-01', parts: null },
      { snapshot_date: '2026-10-01', parts: { cash: 2 } },
    ];
    expect(lastSnapshotWithParts(rows).snapshot_date).toBe('2026-10-01');
    expect(lastSnapshotWithParts([{ snapshot_date: '2026-10-01', parts: null }])).toBeNull();
  });
});

describe('whatChanged', () => {
  it('counts a debt paid down as a gain and lists the biggest effect first', () => {
    const { rows, total } = whatChanged({ cash: 50000, investments: 20000, loans: 70000 }, { cash: 45000, investments: 30000, loans: 60000 });
    expect(rows.map((r) => [r.key, r.effect])).toEqual([
      ['investments', 10000],
      ['loans', 10000],
      ['cash', -5000],
    ]);
    expect(total).toBe(15000);
  });

  it('counts a new group from nothing and leaves out what did not move', () => {
    const { rows } = whatChanged({ cash: 100 }, { cash: 100, cards: 300 });
    expect(rows).toEqual([{ key: 'cards', label: 'Credit cards', debt: true, from: 0, to: 300, effect: -300 }]);
  });
});

describe('liquidity', () => {
  it('puts cash and investments within reach and deposits and schemes away', () => {
    expect(liquidity({ cash: 50000, deposits: 50000, investments: 30000, schemes: 40000, other: 0 })).toEqual({ liquid: 80000, locked: 90000, share: 80000 / 170000 });
    expect(liquidity({ cash: 0, deposits: 0, investments: 0, schemes: 0, other: 0 }).share).toBeNull();
  });
});

describe('debtToAssets', () => {
  it('names the share owed against the assets', () => {
    expect(debtToAssets(100000, 20000)).toEqual({ ratio: 0.2, tone: 'healthy', label: 'Healthy' });
    expect(debtToAssets(100000, 40000).tone).toBe('watch');
    expect(debtToAssets(100000, 50000).tone).toBe('high');
    expect(debtToAssets(0, 100)).toBeNull();
  });
});

const point = (y, m, net, isLive = false) => ({ date: new Date(y, m, 1), net, isLive });

describe('nextMilestone', () => {
  it('finds the next round number and how far along the way the figure is', () => {
    const m = nextMilestone(300000, []);
    expect(m).toMatchObject({ target: 500000, from: 250000, remaining: 200000, progress: 0.2, months: null, eta: null });
  });

  it('dates it at the pace of the past year', () => {
    const series = [point(2025, 6, 100000), point(2026, 0, 200000), point(2026, 5, 300000), point(2026, 11, 400000, true)];
    const m = nextMilestone(400000, series);
    // From January to December is 11 months; 200k over 11 months.
    expect(m.pace).toBeCloseTo(200000 / ((new Date(2026, 11, 1) - new Date(2026, 0, 1)) / (30.44 * 86400000)), 6);
    expect(m.months).toBe(Math.ceil(100000 / m.pace));
    expect(m.eta).toEqual(new Date(2026, 11 + m.months, 1));
  });

  it('promises no date on one point or a pace that is not upwards', () => {
    expect(nextMilestone(400000, [point(2026, 11, 400000, true)]).eta).toBeNull();
    const falling = nextMilestone(400000, [point(2026, 5, 450000), point(2026, 11, 400000, true)]);
    expect(falling.pace).toBeLessThan(0);
    expect(falling.eta).toBeNull();
  });

  it('picks a round number in the currency on screen', () => {
    // 1 AED shown as 20 of another currency: 300k AED is 6M there, so the
    // next milestone is 10M there, 500k AED.
    const m = nextMilestone(300000, [], 20);
    expect(m.target).toBe(500000);
    expect(m.from).toBe(250000);
  });

  it('starts from nothing for a figure below the first step or below zero', () => {
    expect(nextMilestone(-5000, [])).toMatchObject({ target: 10000, from: 0, progress: 0 });
  });
});
