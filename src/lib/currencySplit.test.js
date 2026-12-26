import { describe, expect, it } from 'vitest';
import { currencySplit } from './currencySplit';

const acc = (id, type, currency, balance_aed, x = {}) => ({ id, type, currency, balance: balance_aed, balance_aed, is_shared: true, balance_as_of: '2026-10-01', ...x });
const ACCOUNTS = [
  acc('a', 'checking', 'AED', 1000),
  acc('b', 'checking', 'INR', 300),
  acc('c', 'broker_funds', 'USD', 200),
  acc('d', 'credit_card', 'AED', 400),
  acc('e', 'loan', 'INR', 100),
  acc('f', 'savings', 'AED', 999, { archived_at: '2026-01-01' }),
];
const HOLDINGS = [
  { id: 'h', asset_class: 'us_equity', currency: 'USD', value_aed: 1500, priced_at: '2026-10-01', quantity: 1, is_shared: true },
  { id: 'i', asset_class: 'india_equity', currency: 'INR', value_aed: 700, priced_at: '2026-10-01', quantity: 1, is_shared: false, owner_member_id: 'me' },
  { id: 'j', asset_class: 'us_equity', currency: 'USD', value_aed: 0, priced_at: null, quantity: 1, is_shared: true },
];

describe('currencySplit', () => {
  it('adds up what is owned in each currency, biggest first', () => {
    const { parts, total } = currencySplit(ACCOUNTS, HOLDINGS);
    expect(parts.map((p) => [p.id, p.value])).toEqual([['USD', 1700], ['AED', 1000], ['INR', 1000]]);
    expect(total).toBe(3700);
  });
  it('sets what the rupee moves against what is owed in it', () => {
    expect(currencySplit(ACCOUNTS, HOLDINGS).rupee).toBe(900);
  });
  it('counts one person’s share, and holds no part for a currency with nothing in it', () => {
    expect(currencySplit(ACCOUNTS, HOLDINGS, 'other').parts.map((p) => [p.id, p.value])).toEqual([['USD', 850], ['AED', 500], ['INR', 150]]);
    expect(currencySplit([ACCOUNTS[0]], []).parts.map((p) => p.id)).toEqual(['AED']);
  });
});
