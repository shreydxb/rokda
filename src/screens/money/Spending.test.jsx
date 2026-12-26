import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { renderScreen } from '../../test/renderScreen';

// Whatever an editor asks for comes back empty.
vi.mock('../../lib/supabaseClient', () => {
  const chain = new Proxy(() => chain, { get: (_, key) => (key === 'then' ? (done) => Promise.resolve({ data: [], error: null }).then(done) : () => chain) });
  return { supabase: { from: () => chain } };
});
const scopeState = { scope: 'both' };
vi.mock('../../lib/ScopeContext', async (original) => ({ ...(await original()), useScope: () => scopeState }));
const { default: Spending } = await import('./Spending');

const CATS = [
  { id: 'food', name: 'Food & Dining', kind: 'expense', parent_id: null },
  { id: 'groc', name: 'Groceries', kind: 'expense', parent_id: 'food' },
  { id: 'dine', name: 'Dining out', kind: 'expense', parent_id: 'food' },
  { id: 'trip', name: 'Travel', kind: 'expense', parent_id: null },
];
const MEMBERS = [{ id: 'm1', display_name: 'Alex' }, { id: 'm2', display_name: 'Sam' }];
let n = 0;
const row = (occurred_at, amount, category_id, merchant, x = {}) => ({ id: `t${(n += 1)}`, occurred_at, amount, category_id, merchant, kind: 'expense', is_shared: true, account_id: 'a1', ...x });
// Three usual months of 300 groceries, then October to the 15th.
const ROWS = [
  ...['2026-07', '2026-08', '2026-09'].map((m) => row(`${m}-04`, -300, 'groc', 'Grocer')),
  row('2026-10-03', -200, 'groc', 'Grocer'),
  row('2026-10-03', -100, 'dine', 'Cafe'),
  row('2026-10-09', -100, 'groc', 'GROCER'),
  row('2026-10-10', -500, 'trip', 'Airline'),
  row('2026-10-20', -900, 'trip', 'Next week'),
];

let search = '';
let path = '';
function Probe() {
  const at = useLocation();
  search = at.search;
  path = at.pathname;
  return null;
}
const show = (transactions = ROWS, url = '/money?tab=spending', data = {}) =>
  renderScreen(
    <MemoryRouter initialEntries={[url]}>
      <Probe />
      <Spending household={{ id: 'h' }} members={MEMBERS} me={MEMBERS[0]} loading={false} data={{ transactions, categories: CATS, accounts: [{ id: 'a1', name: 'Bank', type: 'checking' }], loaded: { transactions: true, categories: true }, errors: {}, reload: vi.fn(), ...data }} />
    </MemoryRouter>,
  );
const text = (name) => screen.getByRole('region', { name }).textContent;

beforeEach(() => {
  scopeState.scope = 'both';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 15, 12));
});
afterEach(() => vi.useRealTimers());

describe('Spending', () => {
  it("says the month against the usual one, and what made the difference", () => {
    show();
    expect(text('Twelve months')).toMatch(/AED900so far in October, 600 more than usual by the 15th/);
    expect(text('Twelve months')).toMatch(/Mostly Travel \(500 more\) and Food & Dining \(100 more\)\./);
  });

  it('chooses a month from its column, and compares a finished one with the months before it', () => {
    show();
    expect(screen.getByRole('button', { name: 'October 2026, so far, 900' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'September 2026, 300' }));
    expect(search).toBe('?tab=spending&month=2026-09');
    expect(text('Twelve months')).toMatch(/AED300in September 2026, the same as usual/);
    // The newer months stay, to go back to.
    fireEvent.click(screen.getByRole('button', { name: 'October 2026, so far, 900' }));
    expect(search).toBe('?tab=spending');
  });

  it('changes the whole page to one group, keeps it in the address, and lists its categories', () => {
    show();
    fireEvent.click(within(screen.getByRole('region', { name: 'Where it went' })).getByRole('button', { name: /^Food & Dining/ }));
    expect(search).toBe('?tab=spending&group=food');
    expect(text('Food & Dining, twelve months')).toMatch(/AED400so far in October, 100 more than usual/);
    expect(screen.getByRole('list', { name: 'Food & Dining, by category' }).textContent).toBe('Groceries300Dining out100');
    expect(screen.getByRole('button', { name: '10 October, nothing spent' })).toBeTruthy();
    expect(text('Biggest shops for Food & Dining')).not.toMatch(/Airline/);
    fireEvent.click(screen.getByRole('button', { name: 'Show all spending' }));
    expect(search).toBe('?tab=spending');
  });

  it('keeps a chosen group in a month that had none of it', () => {
    show(ROWS, '/money?tab=spending&month=2026-08&group=trip');
    expect(text('Travel, twelve months')).toMatch(/AED0/);
    expect(screen.getByRole('button', { name: 'October 2026, so far, 500' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Where it went' })).getByRole('button', { name: /^Travel/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it("lists a day's records beside the calendar, and opens one", () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: '3 October, 300' }));
    const day = screen.getByRole('region', { name: 'Saturday 3 October' });
    expect([...day.querySelectorAll('.gr-item-name')].map((e) => e.textContent)).toEqual(['Grocer', 'Cafe']);
    expect(within(day).getByRole('link', { name: /Open the day/ }).getAttribute('href')).toBe('/money?tab=activity&from=2026-10-03&to=2026-10-03');
    fireEvent.click(within(day).getByRole('button', { name: /Cafe/ }));
    expect(screen.getByRole('dialog', { name: 'Edit transaction' })).toBeTruthy();
  });

  it('goes back to the shops, and forgets the day when the month changes', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: '3 October, 300' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to shops' }));
    expect(screen.getByRole('region', { name: 'Biggest shops' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '3 October, 300' }));
    fireEvent.click(screen.getByRole('button', { name: 'September 2026, 300' }));
    expect(screen.getByRole('region', { name: 'Biggest shops' })).toBeTruthy();
  });

  it('goes back past the last twelve months with the twelve before', () => {
    show([row('2025-06-04', -80, 'groc', 'Old shop'), ...ROWS], '/money?tab=spending&month=2025-06');
    expect(screen.getByRole('button', { name: 'June 2025, 80' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'July 2024, 0' })).toBeTruthy();
  });

  it('has no days still to come', () => {
    show();
    expect(screen.getByRole('button', { name: '20 October, still to come' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Next month' }).disabled).toBe(true);
  });

  it('ranks the shops for the month or the twelve, each opening its records', () => {
    show();
    const card = screen.getByRole('region', { name: 'Biggest shops' });
    const names = () => [...card.querySelectorAll('.gr-item-name')].map((e) => e.textContent);
    expect(names()).toEqual(['Airline', 'Grocer', 'Cafe']);
    expect(card.textContent).toMatch(/2 payments, about 150 each/);
    fireEvent.click(within(card).getByRole('button', { name: '12 months' }));
    expect(names()).toEqual(['Grocer', 'Airline', 'Cafe']);
    fireEvent.click(within(card).getByRole('link', { name: /Grocer/ }));
    expect(path + search).toBe('/money?tab=activity&q=Grocer&from=2025-11-01&to=2026-10-31');
  });

  it("counts one person's share", () => {
    scopeState.scope = 'me';
    show();
    expect(text('Twelve months')).toMatch(/AED450so far/);
  });

  it('is a clean page on the first of a month, with a usual one to go by', () => {
    vi.setSystemTime(new Date(2026, 10, 1, 9));
    show(ROWS.slice(0, -1));
    expect(text('Twelve months')).toMatch(/AED0so far in November\. A usual month takes/);
    expect(text('Where it usually goes')).toMatch(/in a usual month/);
    // The shops open on the year, and the month says it is empty.
    const card = screen.getByRole('region', { name: 'Biggest shops' });
    expect(card.textContent).toMatch(/Grocer/);
    fireEvent.click(within(card).getByRole('button', { name: 'November' }));
    expect(card.textContent).toMatch(/Nothing recorded for November yet\./);
  });

  it('shows this month when the address asks for one still to come', () => {
    show(ROWS, '/money?tab=spending&month=2027-03');
    expect(text('Twelve months')).toMatch(/so far in October/);
  });

  it('says it could not load rather than showing nothing spent', () => {
    show([], '/money?tab=spending', { loaded: { categories: true }, errors: { transactions: 'network' } });
    expect(screen.queryByRole('region', { name: 'Twelve months' })).toBeNull();
    expect(screen.getByText(/rather than shown as nothing spent/)).toBeTruthy();
  });

  it('starts empty for a household with nothing recorded', () => {
    show([]);
    expect(screen.getByText('Nothing recorded yet')).toBeTruthy();
  });
});
