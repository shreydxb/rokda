import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotEnoughToProject from './NotEnoughToProject';
import OverviewEmpty from '../overview/OverviewEmpty';

// The accounts are Net worth's ledger since the revamp (phase 5a), so a way
// to add one opens the add-account drawer there rather than naming the
// Accounts tab that was (SHR-387).
describe('the ways to add an account', () => {
  it('opens the add-account drawer from Planning', () => {
    render(
      <MemoryRouter>
        <NotEnoughToProject inputs={{ why: 'no-budget', monthCount: 0 }} startNetWorth={null} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Add an account' }).getAttribute('href')).toBe('/wealth?account=new');
  });

  it('opens the add-account drawer from an empty Overview', () => {
    const went = [];
    render(<OverviewEmpty navigate={(to) => went.push(to)} onAddTransaction={() => {}} />);
    screen.getByRole('button', { name: '+ Account' }).click();
    expect(went).toEqual(['/wealth?account=new']);
  });
});
