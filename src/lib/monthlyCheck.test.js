import { describe, expect, it } from 'vitest';
import { cashReserve } from './monthlyCheck';

// Planning audit, 2.11: the cash reserve, on synthetic figures.
describe('cashReserve', () => {
  const account = (id, type, aed, extra = {}) => ({ id, type, currency: 'AED', balance: aed, balance_aed: aed, archived_at: null, ...extra });
  const accounts = [
    account('c', 'checking', 10000),
    account('s', 'savings', 20000),
    // Not cash to hand: a deposit, investments, a card, a closed account.
    account('f', 'fd', 50000),
    account('i', 'investment', 90000),
    account('k', 'credit_card', 3000),
    account('x', 'savings', 7000, { archived_at: '2026-01-01T00:00:00Z' }),
  ];

  it('counts the open current, savings and cash accounts, as months of the plan\'s spending', () => {
    expect(cashReserve({ accounts, monthlySpend: 6000, keptCost: 36000 })).toEqual({ liquid: 30000, unvalued: 0, months: 5, target: 36000, targetMonths: 6 });
  });

  it('has no months without spending to divide by, and no target without a kept goal', () => {
    expect(cashReserve({ accounts, monthlySpend: null })).toMatchObject({ liquid: 30000, months: null, target: null, targetMonths: null });
    expect(cashReserve({ accounts, monthlySpend: 6000, keptCost: 0 })).toMatchObject({ months: 5, target: null });
  });

  it('counts an account with no AED value as nothing, and says how many there are', () => {
    const rupees = { id: 'r', type: 'savings', currency: 'INR', balance: 100000, balance_aed: null, archived_at: null };
    expect(cashReserve({ accounts: [...accounts, rupees], monthlySpend: 6000 })).toMatchObject({ liquid: 30000, unvalued: 1 });
  });
});
