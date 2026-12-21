// Recent activity on Overview is a glance: a few records and a way into
// Activity, where records are looked into properly (SHR-328).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderScreen } from '../test/renderScreen';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

vi.mock('../lib/useHousehold', () => ({
  useHousehold: () => ({
    household: { id: 'hh', name: 'Test' },
    members: [{ id: 'm1', display_name: 'Partner A' }],
    me: { id: 'm1', display_name: 'Partner A' },
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

const transactions = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, amount: -(i + 1) * 10, kind: 'expense', occurred_at: `2026-10-${String(18 - i).padStart(2, '0')}`, is_shared: true, merchant: `Shop ${i + 1}` }));
// Scheduled for later this month: not yet one of the newest records (the
// review of the whole revamp; Activity leaves it out by default too).
transactions.push({ id: 'later', amount: -500, kind: 'expense', occurred_at: '2026-10-28', is_shared: true, merchant: 'Planned' });
// Overview also reads Planning's records, for its Plan strip.
vi.mock('./usePlanningData', async () => {
  const { emptyPlanning } = await import('../test/planningStub');
  return { usePlanningData: () => emptyPlanning() };
});
vi.mock('./useOverviewData', async (importOriginal) => ({
  ...(await importOriginal()),
  useOverviewData: () => ({
    loading: false,
    accounts: [{ id: 'a1', name: 'Current account', type: 'current', currency: 'AED', balance: 20000, balance_aed: 20000, balance_as_of: '2026-10-20', is_shared: true, owner_member_id: null, archived_at: null }],
    transactions,
    categories: [],
    recurring: [
      { id: 'r1', name: 'Salary A', amount: 10000, cadence: 'monthly', next_due_date: '2026-10-25', is_shared: true, active: true },
      { id: 'r2', name: 'Salary B', amount: 8000, cadence: 'monthly', next_due_date: '2026-10-30', is_shared: true, active: true },
    ],
    netWorthSnapshots: [],
    holdings: [],
    backupRecords: [],
    errors: {},
    loadedAt: new Date(),
    reload: () => {},
  }),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 20, 12));
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('Overview: recent activity', () => {
  it('shows the five newest records and links to the rest in Activity', async () => {
    const { default: Overview } = await import('./Overview');
    renderScreen(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/money" element={<div>Activity page</div>} />
        </Routes>
      </MemoryRouter>,
    );
    const section = screen.getByRole('region', { name: 'Recent' });
    expect([...section.querySelectorAll('.ov-recent-row')].map((r) => r.querySelector('.ov-recent-main').textContent)).toEqual(['Shop 1', 'Shop 2', 'Shop 3', 'Shop 4', 'Shop 5']);
    // Every date, not this month only (SHR-424); the person stays the sidebar's.
    expect(new URLSearchParams(screen.getByText('All records in Activity →').getAttribute('href').split('?')[1]).get('range')).toBe('all');
    fireEvent.click(screen.getByText('All records in Activity →'));
    expect(screen.getByText('Activity page')).toBeTruthy();
  });

  // As Activity shows it: the person's share, and the whole under it, so a
  // shared payment doesn't read as all theirs (SHR-424).
  it("shows one person's share of a shared record, with the whole under it", async () => {
    localStorage.setItem('rokda.scope', 'me');
    const { default: Overview } = await import('./Overview');
    renderScreen(
      <MemoryRouter initialEntries={['/']}>
        <Overview />
      </MemoryRouter>,
    );
    const amount = screen.getByRole('region', { name: 'Recent' }).querySelector('.ov-recent-row .ds-num');
    expect(amount.textContent).toBe('−5half of −10');
  });
});

// The review of the whole revamp: spending with no category was left out of
// Where it went, so a month whose biggest spend was uncategorised never said so.
describe('Overview: where it went', () => {
  it('shows uncategorised spending as a bar of its own', async () => {
    const { default: Overview } = await import('./Overview');
    renderScreen(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Overview />} />
        </Routes>
      </MemoryRouter>,
    );
    const card = screen.getByRole('region', { name: 'Where it went' });
    expect(card.textContent).toContain('Uncategorised');
    expect(card.textContent).not.toContain('No spending this month.');
  });
});

// The outside review, E-13: the link to the period's records is a real
// link, so Enter follows it and it can be opened in a new tab; it was a span
// that only a click moved. The revamp names it by how many there are.
describe('Overview: Records links', () => {
  it('are links with somewhere to go', async () => {
    const { default: Overview } = await import('./Overview');
    renderScreen(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Overview />} />
        </Routes>
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link', { name: /^\d+ transactions?$/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.tagName).toBe('A');
      expect(link.getAttribute('href')).toMatch(/^\/money\?/);
    }
  });
});

// Round 2 of the outside review, E2-7: "History", "Activity", "All records in
// Activity" and "Wealth" moved only on a click; the last was a div with a
// link's role and no way to follow it from the keyboard. Each is a link.
describe('Overview: the section links', () => {
  it('are links with somewhere to go', async () => {
    const { default: Overview } = await import('./Overview');
    renderScreen(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Overview />} />
        </Routes>
      </MemoryRouter>,
    );
    const href = (name) => {
      const link = screen.getByRole('link', { name });
      expect(link.tagName).toBe('A');
      return link.getAttribute('href');
    };
    expect(href('Net worth →')).toBe('/wealth');
    expect(href('Activity →')).toBe('/money');
    expect(href('All records in Activity →')).toBe('/money?tab=activity&range=all');
    expect(href('Recurring →')).toBe('/money?tab=recurring');
    expect(screen.getAllByRole('link', { name: 'Budget →' }).every((l) => l.getAttribute('href') === '/money?tab=budget')).toBe(true);
  });
});
