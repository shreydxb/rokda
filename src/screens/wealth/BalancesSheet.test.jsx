import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { renderScreen } from '../../test/renderScreen';
import { asOfMoment, balanceSections, balanceToStore, readAmount } from '../../lib/balanceSheet';

const db = vi.hoisted(() => ({ writes: [], answer: () => ({ data: [{ id: 'x' }], error: null }) }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      update: (row) => ({
        eq: (_, id) => ({
          select: async () => {
            db.writes.push({ table, id, row });
            return db.answer(id);
          },
        }),
      }),
    }),
  },
}));
const { default: BalancesSheet } = await import('./BalancesSheet');

const acc = (id, type, over = {}) => ({ id, name: `${id} account`, type, currency: 'AED', balance: 0, balance_as_of: null, is_shared: true, archived_at: null, ...over });
const ACCOUNTS = [
  acc('bank', 'checking'), acc('rupees', 'savings', { currency: 'INR', balance: 5000, balance_as_of: '2026-12-01T08:00:00Z' }), acc('card', 'credit_card'), acc('loan', 'loan'), acc('broker', 'broker_funds'), acc('car', 'other'),
  acc('fd', 'fd', { principal: 100, interest_rate_pct: 3 }), acc('ppf', 'investment', { scheme: 'ppf' }), acc('gone', 'checking', { archived_at: '2026-01-01' }),
];
const onClose = vi.fn();
const onSaved = vi.fn(async () => {});
const draw = () => renderScreen(<BalancesSheet accounts={ACCOUNTS} onClose={onClose} onSaved={onSaved} />);
const type = (name, value) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const save = () => act(async () => fireEvent.submit(document.querySelector('form')));

beforeEach(() => {
  db.writes = [];
  db.answer = () => ({ data: [{ id: 'x' }], error: null });
  vi.clearAllMocks();
});

describe('what the sheet asks for', () => {
  it('every open balance a person has to say, and none that is worked out', () => {
    expect(balanceSections(ACCOUNTS).map((s) => [s.id, s.accounts.map((a) => a.id)])).toEqual([['bank', ['bank', 'rupees']], ['owed', ['card', 'loan']], ['broker', ['broker']], ['other', ['car']]]);
  });
  it('reads an amount as people type it, and nothing else', () => {
    expect(['12,500.50', '12 500', '-300', '−300', '0', '.5'].map(readAmount)).toEqual([12500.5, 12500, -300, -300, 0, 0.5]);
    expect(['', 'abc', '1.2.3', '12k', '-'].map(readAmount)).toEqual([null, null, null, null, null]);
  });
  it('stores a loan as what is owed, and dates a past day at its end', () => {
    expect([balanceToStore({ type: 'loan' }, -900), balanceToStore({ type: 'credit_card' }, -50)]).toEqual([900, -50]);
    const now = new Date('2027-01-05T10:00:00+04:00');
    expect(asOfMoment('2027-01-05', now)).toBe(now.toISOString());
    expect(asOfMoment('2027-01-01', now)).toBe('2027-01-01T19:59:59.000Z');
  });
});

describe('BalancesSheet', () => {
  it('saves only what was typed, together, each dated', async () => {
    draw();
    expect(screen.getAllByText('Never entered')).toHaveLength(5);
    type(/bank account/, '12,500.50');
    type(/card account/, '0');
    fireEvent.click(screen.getByRole('button', { name: 'Save 2 balances' }));
    await save();
    const byId = Object.fromEntries(db.writes.map((w) => [w.id, w.row]));
    expect(Object.keys(byId).sort()).toEqual(['bank', 'card']);
    expect(byId.bank.balance).toBe(12500.5);
    // Zero is an answer: nothing owed, confirmed.
    expect(byId.card.balance).toBe(0);
    expect(byId.card.balance_as_of).toBeTruthy();
    expect(onSaved).toHaveBeenCalledWith(2);
    expect(onClose).toHaveBeenCalled();
  });
  it('saves nothing while one entry isn’t a number', async () => {
    draw();
    type(/bank account/, '100');
    type(/card account/, 'twelve');
    await save();
    expect(db.writes).toEqual([]);
    expect(screen.getByRole('alert').textContent).toBe('Enter a number.');
  });
  it('keeps what failed on the sheet, and doesn’t call it saved', async () => {
    db.answer = (id) => (id === 'card' ? { data: null, error: { message: 'timed out' } } : id === 'loan' ? { data: [], error: null } : { data: [{ id }], error: null });
    draw();
    type(/bank account/, '100');
    type(/card account/, '200');
    type(/loan account/, '300');
    await save();
    expect(onSaved).toHaveBeenCalledWith(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('1 saved, 2 not. Try the rest again.')).toBeTruthy();
    expect(screen.getByText('timed out')).toBeTruthy();
    expect(screen.getByText(/may have been removed elsewhere/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /bank account/ }).value).toBe('');
    expect(screen.getByRole('textbox', { name: /card account/ }).value).toBe('200');
  });
  it('asks before throwing typed figures away', () => {
    draw();
    type(/bank account/, '100');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Discard/ })).toBeTruthy();
  });
});
