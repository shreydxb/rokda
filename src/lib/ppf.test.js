import { describe, expect, it } from 'vitest';
import { PPF_YEAR_LIMIT, financialYear, ppfMaturityItems, ppfYearDeposits } from './ppf';
import { buildTodo } from './todo';
import { buildAttentionItems } from './attention';

const deposit = (id, occurred_at, extra = {}) => ({ id, account_id: 'ppf', kind: 'transfer', amount: 2000, currency: 'INR', native_amount: 50000, occurred_at, ...extra });

describe('financialYear', () => {
  it('runs from 1 April to 31 March', () => {
    expect(financialYear('2027-04-01')).toEqual({ start: '2027-04-01', end: '2028-03-31', label: '2027–28' });
    expect(financialYear('2027-03-31')).toEqual({ start: '2026-04-01', end: '2027-03-31', label: '2026–27' });
  });
});

describe('ppfYearDeposits', () => {
  it("adds the year's money in, in rupees, leaving out other years, other accounts, money out and the one being edited", () => {
    const rows = [
      deposit('a', '2027-04-02'),
      deposit('b', '2027-09-10', { currency: 'AED', native_amount: null, amount: 1000 }),
      deposit('c', '2027-03-30'),
      deposit('d', '2027-05-01', { account_id: 'bank' }),
      deposit('e', '2027-06-01', { amount: -2000, native_amount: -50000 }),
      deposit('f', '2027-07-01'),
      { ...deposit('g', '2027-07-02'), kind: 'expense' },
    ];
    expect(ppfYearDeposits(rows, 'ppf', '2027-12-01', 25, 'f')).toBe(50000 + 25000);
    expect(PPF_YEAR_LIMIT).toBe(150000);
  });
});

describe('ppfMaturityItems', () => {
  const account = { id: 'ppf', name: 'PPF', scheme: 'ppf', maturity_date: '2030-04-01', is_shared: true, archived_at: null };
  const at = (iso) => new Date(`${iso}T12:00:00`);

  it('says nothing until 90 days before maturity', () => {
    expect(ppfMaturityItems([account], null, at('2029-12-01'))).toEqual([]);
  });

  it('asks for the withdrawal from 90 days before, and more firmly once matured', () => {
    const [soon] = ppfMaturityItems([account], null, at('2030-02-01'));
    expect(soon).toMatchObject({ kind: 'ppf_maturity', severity: 'info', status: 'Matures in 59d', accountId: 'ppf' });
    const [due] = ppfMaturityItems([account], null, at('2030-04-10'));
    expect(due).toMatchObject({ severity: 'warn', title: 'PPF has matured' });
  });

  it('leaves out an archived account and one that is not a PPF', () => {
    expect(ppfMaturityItems([{ ...account, archived_at: '2030-04-20' }, { ...account, id: 'fd', scheme: null }], null, at('2030-04-10'))).toEqual([]);
  });

  it('reaches the To do, with a link to the account', () => {
    const attention = buildAttentionItems({ transactions: [], recurring: [], accounts: [{ ...account, balance_as_of: '2030-03-01T00:00:00Z', principal: 1, interest_rate_pct: 7.1 }], holdings: [], categories: [], scopeMemberId: null, now: at('2030-02-01') });
    const row = buildTodo({ attention }).find((r) => r.id === 'ppf-maturity-ppf');
    expect(row).toMatchObject({ group: 'Today', action: { kind: 'link', label: 'Open account' } });
  });
});
