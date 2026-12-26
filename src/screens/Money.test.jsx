import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { renderScreen } from '../test/renderScreen';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));
vi.mock('../lib/useHousehold', () => ({
  useHousehold: () => ({ household: { id: 'hh', name: 'Test' }, members: [], me: { id: 'm1' }, loading: false, error: null, reload: async () => {} }),
}));
// The tabs' own content is not what is tested here.
vi.mock('./money/MonthEnd', () => ({ default: () => <div>Month end content</div> }));
// Activity puts a control in the page header, as every rebuilt tab does.
vi.mock('./money/Activity', async () => {
  const { Tools } = await import('./PageTools');
  return {
    default: () => (
      <div>
        Activity
        <Tools>
          <button type="button">Next month</button>
        </Tools>
      </div>
    ),
  };
});
vi.mock('./money/Budget', () => ({ default: () => <div>Budget</div> }));
vi.mock('./money/Spending', () => ({ default: () => <div>Spending content</div> }));

const overview = { reload: vi.fn(async () => {}), intake: [], loading: false, errors: {}, loadedAt: new Date() };
const planning = { reload: vi.fn(async () => {}) };
vi.mock('./useOverviewData', () => ({
  useOverviewData: () => ({ loading: overview.loading, refreshing: false, errors: overview.errors, loaded: {}, loadedAt: overview.loadedAt, intake: overview.intake, accounts: [], categories: [], reload: overview.reload }),
}));
vi.mock('./usePlanningData', () => ({
  usePlanningData: () => ({ loading: false, refreshing: false, errors: { goals: 'network' }, loaded: {}, reload: planning.reload }),
}));

const { default: Money } = await import('./Money');

// Month end takes Review's place (the revamp, phase 4d): an old link or
// bookmark to the review opens it, for the same month.
describe('Money -> Month end', () => {
  function Where() {
    return <output data-testid="where">{useLocation().search}</output>;
  }

  it('opens an old Review link as Month end, and has no Review tab', () => {
    renderScreen(
      <MemoryRouter initialEntries={['/money?tab=review&month=2026-10']}>
        <Where />
        <Money />
      </MemoryRouter>,
    );
    expect(screen.getByText('Month end content')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Month end' }).getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('?tab=review&month=2026-10');
  });

  // The goals were read only for the review's What to do next, which left
  // with it (the design note: its goal set-asides are on Overview's To do).
  it('reads no planning records on Month end', async () => {
    renderScreen(
      <MemoryRouter initialEntries={['/money?tab=monthend']}>
        <Money />
      </MemoryRouter>,
    );
    expect(screen.getByText('Month end content')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Refresh' })));
    expect(overview.reload).toHaveBeenCalled();
    expect(planning.reload).not.toHaveBeenCalled();
    expect(screen.queryByText('Couldn’t load goals.')).toBeNull();
  });
});

// The revamp, phase 4 (design/prototype): each tab's controls sit in the page
// header beside Refresh, and the month is shared by the tabs.
describe('Money: the header and the month', () => {
  function Where() {
    return <output data-testid="where">{useLocation().search}</output>;
  }

  it("puts the tab's controls in the page header", () => {
    renderScreen(
      <MemoryRouter initialEntries={['/money']}>
        <Money />
      </MemoryRouter>,
    );
    const control = screen.getByRole('button', { name: 'Next month' });
    expect(control.closest('.fresh-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Next month' })).toHaveLength(1);
  });

  it('keeps the month when another tab is opened', () => {
    renderScreen(
      <MemoryRouter initialEntries={['/money?month=2026-09&cat=c1']}>
        <Where />
        <Money />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Budget' }));
    expect(screen.getByTestId('where').textContent).toBe('?tab=budget&month=2026-09');
  });

  // The fresh review of 4a: a link into Activity names its month as a range.
  it("keeps a link's month when another tab is opened", () => {
    renderScreen(
      <MemoryRouter initialEntries={['/money?tab=activity&cat=c1&from=2026-09-01&to=2026-09-30']}>
        <Where />
        <Money />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Budget' }));
    expect(screen.getByTestId('where').textContent).toBe('?tab=budget&month=2026-09');
  });

  // Insights, and Activity's Calendar and Merchants, are Spending now: an old
  // link or bookmark opens it for its month.
  it.each(['tab=insights&month=2026-09', 'view=calendar&month=2026-09', 'tab=activity&view=merchants&from=2026-09-01&to=2026-09-30'])('opens an old link (%s) as Spending for the same month', (old) => {
    renderScreen(
      <MemoryRouter initialEntries={[`/money?${old}`]}>
        <Where />
        <Money />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('where').textContent).toBe('?tab=spending&month=2026-09');
    expect(screen.getByRole('button', { name: 'Spending' }).getAttribute('aria-current')).toBe('page');
  });

  // The Inbox is its own page (the revamp, phase 4c): an old link to Money's
  // Inbox tab opens it.
  it('opens an old Inbox tab link as the Inbox page', () => {
    function Path() {
      return <output data-testid="path">{useLocation().pathname}</output>;
    }
    renderScreen(
      <MemoryRouter initialEntries={['/money?tab=inbox']}>
        <Path />
        <Money />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('path').textContent).toBe('/inbox');
    expect(screen.queryByRole('button', { name: /^Inbox/ })).toBeNull();
  });
});
