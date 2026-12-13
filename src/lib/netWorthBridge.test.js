import { describe, expect, it } from 'vitest';
import { netWorthBridge, partsNet } from './netWorthBridge';

// November was closed on 2 November (Dubai), so the period runs from the 3rd
// to today, the 20th.
const snapshot = { snapshot_date: '2026-10-31', created_at: '2026-11-02T08:00:00Z', parts: { cash: 10000, investments: 5000, loans: 20000 } };
const now = new Date('2026-11-20T10:00:00+04:00');
const OLD = '2026-01-01T00:00:00Z';
const bank = { id: 'bank', type: 'checking', currency: 'AED', balance: 10000, created_at: OLD };
const fund = { id: 'fund', type: 'broker_funds', currency: 'AED', balance: 0, created_at: OLD };
const loan = { id: 'loan', type: 'loan', currency: 'AED', balance: 20000, created_at: OLD };
const share = { id: 'h1', name: 'Share A', currency: 'AED', value_aed: 5000, priced_at: '2026-11-19T00:00:00Z', created_at: OLD };
const history = [{ holding_id: 'h1', as_of: '2026-11-01', value_aed: 5000 }];

const row = (b, key) => b.rows.find((r) => r.key === key)?.amount ?? 0;
const live = (over) => ({ ...snapshot.parts, ...over });

describe('netWorthBridge', () => {
  it('adds up the parts as net worth', () => {
    expect(partsNet({ cash: 100, investments: 50, cards: 10, loans: 40 })).toBe(100);
  });

  it('is nothing without a closed month that kept its parts', () => {
    expect(netWorthBridge({ snapshot: { ...snapshot, parts: null }, liveParts: {} })).toBeNull();
  });

  it('puts what was kept from income down to income, and leaves nothing unexplained', () => {
    const transactions = [
      { id: 't1', kind: 'income', amount: 3000, occurred_at: '2026-11-05' },
      { id: 't2', kind: 'expense', amount: -1000, occurred_at: '2026-11-06' },
      // On the day of the close: already in its balances.
      { id: 't3', kind: 'expense', amount: -400, occurred_at: '2026-11-02' },
    ];
    const b = netWorthBridge({ snapshot, liveParts: live({ cash: 12000 }), accounts: [bank], holdings: [share], holdingHistory: history, transactions, now });
    expect(b.total).toBe(2000);
    expect(row(b, 'kept')).toBe(2000);
    expect(b.rows.find((r) => r.key === 'kept').detail).toEqual({ income: 3000, spend: 1000 });
    expect(b.unexplained).toBeCloseTo(0);
  });

  it('counts a buy at an unchanged price as nothing, and a price move as the market', () => {
    const trades = [{ holding_id: 'h1', kind: 'buy', trade_date: '2026-11-10', units: 10, price: 100, cash_amount: -1000, funds_account_id: 'fund' }];
    const unchanged = netWorthBridge({ snapshot, liveParts: live({}), accounts: [bank, fund], holdings: [{ ...share, value_aed: 6000 }], holdingHistory: history, holdingTrades: trades, now });
    expect(unchanged.total).toBe(0);
    expect(row(unchanged, 'market')).toBe(0);
    expect(unchanged.unexplained).toBeCloseTo(0);

    const rose = netWorthBridge({ snapshot, liveParts: live({ investments: 5500 }), accounts: [bank], holdings: [{ ...share, value_aed: 5500 }], holdingHistory: history, now });
    expect(row(rose, 'market')).toBe(500);
    expect(rose.unexplained).toBeCloseTo(0);
  });

  it('counts a sale for more than the value at the close as the market', () => {
    const trades = [{ holding_id: 'h1', kind: 'sell', trade_date: '2026-11-10', units: 50, price: 104, cash_amount: 5200, funds_account_id: 'fund' }];
    const b = netWorthBridge({ snapshot, liveParts: live({ investments: 5200 }), accounts: [bank, fund], holdings: [{ ...share, value_aed: 0 }], holdingHistory: history, holdingTrades: trades, now });
    expect(row(b, 'market')).toBe(200);
    expect(b.unexplained).toBeCloseTo(0);
  });

  it('gives back the loan principal an instalment counted as spending', () => {
    const transactions = [{ id: 'i1', kind: 'expense', amount: -1500, category_id: 'emi', occurred_at: '2026-11-07' }];
    const b = netWorthBridge({ snapshot, liveParts: live({ cash: 8500, loans: 19000 }), accounts: [bank, loan], transactions, debts: [{ id: 'd1', payment_category_id: 'emi' }], now });
    expect(b.total).toBe(-500);
    expect(row(b, 'kept')).toBe(-1500);
    expect(row(b, 'principal')).toBe(1000);
    expect(b.unexplained).toBeCloseTo(0);
  });

  it('puts what the rupee did to money held in it on its own line', () => {
    // 100,000 rupees: 5,000 dirhams at 20 to the dirham, 4,000 at 25.
    const rupees = { id: 'inr', type: 'savings', currency: 'INR', balance: 100000, balance_aed: 4000, created_at: OLD };
    const fx = [{ base: 'AED', quote: 'INR', day: '2026-11-01', rate: 20 }];
    const b = netWorthBridge({ snapshot: { ...snapshot, parts: { cash: 5000 } }, liveParts: { cash: 4000 }, accounts: [rupees], fxRateHistory: fx, inrPerAedNow: 25, now });
    expect(row(b, 'rupee')).toBeCloseTo(-1000);
    expect(b.unexplained).toBeCloseTo(0);
  });

  it('keeps accounts first recorded since apart from what happened to the money', () => {
    const opened = { id: 'new', type: 'savings', currency: 'AED', balance: 7000, created_at: '2026-11-15T09:00:00Z' };
    const b = netWorthBridge({ snapshot, liveParts: live({ cash: 17000 }), accounts: [bank, opened], holdings: [share], holdingHistory: history, now });
    expect(row(b, 'new')).toBe(7000);
    expect(b.unexplained).toBeCloseTo(0);
  });

  it('names a holding whose value at the close is unknown and leaves its movement unexplained', () => {
    const b = netWorthBridge({ snapshot, liveParts: live({ investments: 5400 }), accounts: [bank], holdings: [{ ...share, value_aed: 5400 }], holdingHistory: [], now });
    expect(b.missing).toEqual(['Share A']);
    expect(row(b, 'market')).toBe(0);
    expect(b.unexplained).toBeCloseTo(400);
  });

  it('shows a balance nothing recorded explains as unexplained, not as a cause', () => {
    const b = netWorthBridge({ snapshot, liveParts: live({ cash: 10300 }), accounts: [bank], holdings: [share], holdingHistory: history, now });
    expect(b.rows).toEqual([]);
    expect(b.unexplained).toBeCloseTo(300);
  });
});
