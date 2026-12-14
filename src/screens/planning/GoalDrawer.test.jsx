import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { renderScreen } from '../../test/renderScreen';
import { ScopeProvider } from '../../lib/ScopeContext';
import { CurrencyProvider } from '../../lib/CurrencyContext';
import GoalDrawer from './GoalDrawer';

// A goal opened through its address (the revamp, phase 6b). The fresh review
// of 6b: closing it while a save was in flight went back twice, leaving the
// page the drawer was opened from.

const pending = vi.hoisted(() => ({ finish: null }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: () => ({
      update: () => ({ eq: () => new Promise((resolve) => (pending.finish = () => resolve({ error: null }))) }),
    }),
  },
}));

const GOAL = { id: 'g1', name: 'Car', target_amount: 30000, target_date: '2029-06-30', is_shared: true, owner_member_id: null, note: '', funding_source: '', priority: null };

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

describe('GoalDrawer: closing', () => {
  it('goes back once, however it is closed while a save is in flight', async () => {
    const reload = vi.fn();
    renderScreen(
      <MemoryRouter initialEntries={['/elsewhere', '/planning?tab=goals', { pathname: '/planning', search: '?tab=goals&goal=g1', state: { drawer: true } }]} initialIndex={2}>
        <GoalDrawer household={{ id: 'h' }} members={[]} data={{ goals: [GOAL], goalContributions: [], goalAllocations: [], reload }} />
        <Where />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New car' } });
    fireEvent.click(screen.getByText('Save changes'));
    // While it saves, closed and its changes discarded.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/planning?tab=goals'));
    await act(async () => pending.finish());
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(screen.getByTestId('where').textContent).toBe('/planning?tab=goals');
  });
});

// Planning's leftovers from the revamp (SHR-387).
describe('GoalDrawer: a goal that is not there', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
  const tree = (goals, entry = '/planning?tab=goals&goal=g1') => (
    <MemoryRouter initialEntries={[entry]}>
      <GoalDrawer household={{ id: 'h' }} members={[]} data={{ goals, goalContributions: [], goalAllocations: [], reload: vi.fn() }} />
      <Where />
    </MemoryRouter>
  );

  it('keeps the drawer and its draft when the goal is deleted elsewhere, offering only Close', () => {
    const { rerender } = renderScreen(tree([GOAL]));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New car' } });
    // The same providers renderScreen draws, so the drawer is kept, not remounted.
    rerender(
      <ScopeProvider>
        <CurrencyProvider>{tree([])}</CurrencyProvider>
      </ScopeProvider>,
    );
    expect(screen.getByLabelText('Name').value).toBe('New car');
    expect(screen.getByRole('alert').textContent).toMatch(/This goal was deleted elsewhere/);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('opens nothing for a goal the household does not have, and takes it out of the address', async () => {
    renderScreen(tree([GOAL], '/planning?tab=goals&goal=nope&view=links'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/planning?tab=goals'));
  });

  it('asks before Back takes unsaved changes away', async () => {
    await act(settle);
    window.history.pushState(null, '');
    renderScreen(tree([GOAL]));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New car' } });
    expect(window.history.state?.rokdaBackGuard).toBe(true);
    await act(async () => {
      window.history.back();
      await settle();
    });
    expect(screen.getByText('Discard changes?')).toBeTruthy();
    expect(screen.getByLabelText('Name').value).toBe('New car');
  });
});
