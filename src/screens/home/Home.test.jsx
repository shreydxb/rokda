// Home's net worth and next 30 days (the redesign, December 2026), keeping
// what the reviews of the cockpit they replaced found.
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import NetWorthHero from '../wealth/NetWorthHero';
import { dailyNetWorth } from '../../lib/netWorthDays';
import HomeCash from './HomeCash';

vi.mock('../../lib/supabaseClient', () => ({ supabase: {} }));
const n = (v) => Math.abs(Math.round(v)).toLocaleString('en-US');
const money = { code: 'AED', rateNote: null, fmt: n, fmtCompact: n, fmtBalance: (v) => `${v < 0 ? '−' : ''}${n(v)}`, fmtSigned: (v) => `${v < 0 ? '−' : '+'}${n(v)}` };
const NOW = new Date(2027, 0, 15, 12);
const ME = { id: 'm1', display_name: 'Partner A' };
const BANK = { id: 'a', type: 'checking', currency: 'AED', balance: 100000, balance_aed: 100000, is_shared: true, archived_at: null };
const line = (nights) => dailyNetWorth(nights, { netWorth: 100000, assets: 100000, liabilities: 0 }, NOW);
const night = (d, assets) => ({ day: `2027-01-${String(d).padStart(2, '0')}`, assets, liabilities: 0 });

describe('NetWorthHero', () => {
  const base = { scope: 'both', me: ME, members: [ME], trustworthy: true, money, nw: { netWorth: 100000, liabilities: 0, unvalued: 0, unpricedHoldings: 0 }, accounts: [BANK], holdings: [], scopeMemberId: null, missing: 0, points: line([night(12, 98000), night(13, 98500), night(14, 99000)]), onBalances: () => {} };
  const show = (over = {}) => render(<MemoryRouter><NetWorthHero {...base} {...over} /></MemoryRouter>);

  it('shows the figure, its change since the first night shown, its line and what it is made of', () => {
    show();
    expect(screen.getByRole('region', { name: 'Net worth' }).textContent).toMatch(/AED100,000/);
    expect(document.querySelector('.nh-change').textContent).toBe('▲ +2,000 since 12 Jan, +2.0%');
    const line = screen.getByRole('group', { name: 'Net worth over 3 days' });
    fireEvent.keyDown(line, { key: 'ArrowLeft' });
    expect(screen.getByRole('status').textContent).toBe('14 JanNet worthAED 99,000');
    expect(screen.getByRole('img', { name: 'What you own: Cash 100%' })).toBeTruthy();
  });
  it('says the line grows from here while there are no nights yet', () => {
    show({ points: line([]) });
    expect(screen.queryByRole('group', { name: /Net worth over/ })).toBeNull();
    expect(screen.getByText(/records this every night/)).toBeTruthy();
  });
  it('asks for the balances that are missing, and never calls a part the whole', () => {
    const onBalances = vi.fn();
    show({ missing: 3, points: line([]), onBalances });
    expect(screen.getByText('Net worth, so far')).toBeTruthy();
    expect(screen.getByText('3 balances are missing')).toBeTruthy();
    expect(screen.queryByText(/records this every night/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enter balances' }));
    expect(onBalances).toHaveBeenCalled();
  });
  it('says what the total leaves out, and Not available when it can’t be trusted', () => {
    show({ nw: { ...base.nw, unvalued: 1 } });
    expect(screen.getByText(/Incomplete — excludes 1 account/)).toBeTruthy();
    document.body.innerHTML = '';
    show({ trustworthy: false });
    expect(screen.getByText('Not available')).toBeTruthy();
    expect(screen.queryByText(/100,000/)).toBeNull();
  });
  it('names whose it is under one person, without the household’s line or change', () => {
    show({ scope: 'me', scopeMemberId: 'm1', points: [] });
    expect(screen.getByRole('region', { name: 'Net worth · Partner A' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: /Net worth over/ })).toBeNull();
    expect(document.querySelector('.nh-change')).toBeNull();
  });
});

describe('HomeCash', () => {
  const due = (name, amount, day, over = {}) => ({ occurrenceKey: `${name}-${day}`, name, amount, autopay: false, dueDate: new Date(2027, 0, day), ...over });
  const ahead = (low, over = {}) => ({ line: Array.from({ length: 31 }, (_, i) => (i < 5 ? 10000 : low)), events: [{ key: 'r', day: 5, name: 'Rent', amount: low - 10000 }], low: { day: 5, value: low }, unknown: 0, ...over });
  const show = (items, over = {}) => render(<MemoryRouter><HomeCash items={items} ahead={ahead(3500)} money={money} now={NOW} {...over} /></MemoryRouter>);

  it('says the lowest the cash gets, and lists each bill once', () => {
    show([due('Streaming', -55, 20, { autopay: true }), due('Rent', -6500, 20)]);
    expect(document.querySelector('.hm-cash-say').textContent).toMatch(/^Your cash never drops below AED 3,500 \(20 Jan\)\./);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toMatch(/20Jan.*Rent.*you pay this one.*−6,500/);
    expect(screen.getByRole('group', { name: 'Cash over the next 30 days' })).toBeTruthy();
  });
  it('says when it falls short, and by how much', () => {
    show([due('Rent', -10500, 20)], { ahead: ahead(-500) });
    expect(document.querySelector('.hm-cash-say').textContent).toMatch(/short by AED 500 on 20 Jan/);
  });
  it('draws no line on balances never entered, or on a card with no dirham value without saying so', () => {
    show([due('Rent', -6500, 20)], { missingCash: 2 });
    expect(screen.queryByRole('group', { name: 'Cash over the next 30 days' })).toBeNull();
    expect(screen.getByRole('img', { name: '1 bills and pay days in the next 30 days' })).toBeTruthy();
    document.body.innerHTML = '';
    show([due('Rent', -6500, 20)], { ahead: ahead(3500, { unknown: 1 }) });
    expect(screen.getByText('1 card not converted')).toBeTruthy();
  });
  it('says a late bill and an unconfirmed autopay in words, and shows five with the rest on request', () => {
    show([due('Gym', -250, 15, { late: true }), due('Streaming', -55, 15, { unconfirmed: true }), ...Array.from({ length: 5 }, (_, i) => due(`Bill ${i}`, -10, 16 + i))]);
    expect(screen.getByText('Late')).toBeTruthy();
    expect(screen.getByText('Not confirmed')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
  });
  it('tells no bills set up from none due', () => {
    show([], { hasRecurring: false });
    expect(screen.getByText('No recurring bills or income set up yet.')).toBeTruthy();
  });
  it("keeps a bill's native amount out of the name that may be cut short", () => {
    show([due('Annual insurance renewal with a long name', -4591, 25, { native_amount: -1250, currency: 'USD' })]);
    expect(screen.getByText(/\$1,250/).closest('.gr-item-name')).toBeNull();
  });
});
