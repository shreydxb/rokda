import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/dom';
import { MemoryRouter } from 'react-router-dom';
import { renderScreen as renderBare } from '../../test/renderScreen';
import CashFlow from './CashFlow';

const renderScreen = (ui) => renderBare(<MemoryRouter>{ui}</MemoryRouter>);

const CATS = [
  { id: 'home', name: 'Home', kind: 'expense', parent_id: null },
  { id: 'rent', name: 'Rent', kind: 'expense', parent_id: 'home' },
  { id: 'food', name: 'Food', kind: 'expense', parent_id: null },
  { id: 'pot', name: 'Investing', kind: 'expense', is_savings: true, parent_id: null },
  { id: 'salary', name: 'Salary', kind: 'income', parent_id: null },
];
const tx = (id, category_id, amount, occurred_at) => ({ id, category_id, amount, kind: amount < 0 ? 'expense' : 'income', occurred_at, is_shared: true });
const RECORDS = [
  tx('s10', 'salary', 10000, '2026-10-01'),
  tx('r10', 'rent', -5000, '2026-10-02'),
  tx('s11', 'salary', 10000, '2026-11-01'),
  tx('r11', 'rent', -4000, '2026-11-02'),
  tx('f11', 'food', -1000, '2026-11-05'),
  tx('p11', 'pot', -2000, '2026-11-06'),
];

const renderFlow = (transactions = RECORDS) =>
  renderScreen(
    <CashFlow
      household={{ id: 'h' }}
      me={{ id: 'm1' }}
      members={[{ id: 'm1', display_name: 'Partner' }]}
      loading={false}
      data={{ transactions, categories: CATS, loadedAt: new Date(2026, 10, 20), reload: vi.fn() }}
    />,
  );

describe('Cash flow', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 20));
  });
  afterEach(() => vi.useRealTimers());

  it('says what came in, went out and was kept this month', () => {
    renderFlow();
    expect(screen.getByText('Came in so far').closest('.ds-kpi').textContent).toContain('10,000');
    expect(screen.getByText('Went out so far').closest('.ds-kpi').textContent).toContain('7,000');
    expect(screen.getByText('Went out so far').closest('.ds-kpi').textContent).toContain('2,000 of it into savings');
    expect(screen.getByText('Kept', { selector: 'dt' }).closest('.ds-kpi').textContent).toContain('+3,000');
    // October, the one finished month, kept half.
    expect(screen.getByText('Kept of income', { selector: 'dt' }).closest('.ds-kpi').textContent).toContain('30%');
    expect(screen.getByText('Kept of income', { selector: 'dt' }).closest('.ds-kpi').textContent).toContain('50% over the last month');
  });

  it('draws where the money went, each group a link to its records', () => {
    renderFlow();
    const flow = screen.getByRole('group', { name: 'Where the money went in November 2026' });
    const home = within(flow).getByRole('link', { name: /^Home: 4,000, 40% of income/ });
    expect(home.getAttribute('href')).toContain('cat=home');
    expect(home.getAttribute('href')).toContain('from=2026-11-01');
    expect(within(flow).getByRole('link', { name: /^Investing: 2,000/ })).toBeTruthy();
    // What was kept is not a group of records.
    expect(within(flow).getByText('Kept').closest('a')).toBeNull();
    // One source is the joining bar itself, named beside it.
    expect(within(flow).getByRole('link', { name: /^Salary: 10,000. Open its records/ })).toBeTruthy();
  });

  it('lists the months with what each kept, and opens one', () => {
    renderFlow();
    const table = screen.getByRole('region', { name: 'Money in and out by month' });
    const oct = within(table).getByRole('button', { name: 'Show October 2026' }).closest('tr');
    expect(oct.textContent).toContain('+5,000');
    expect(oct.textContent).toContain('50%');
    expect(within(table).getByText('Nov 2026 · so far')).toBeTruthy();
    fireEvent.click(within(table).getByRole('button', { name: 'Show October 2026' }));
    expect(screen.getByRole('group', { name: 'Where the money went in October 2026' })).toBeTruthy();
  });

  it('says when a month has nothing recorded', () => {
    renderFlow([]);
    expect(screen.getByText('Nothing recorded in November 2026')).toBeTruthy();
  });

  it('draws spending beyond income as coming from savings and balances', () => {
    renderFlow([tx('s', 'salary', 1000, '2026-11-01'), tx('r', 'rent', -1500, '2026-11-02')]);
    expect(screen.getByText('From savings and balances')).toBeTruthy();
    expect(screen.getByText('Kept', { selector: 'dt' }).closest('.ds-kpi').textContent).toContain('More went out than came in');
  });
});
