import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { renderScreen } from '../../test/renderScreen';
import { isoDay } from '../../lib/day';

// Wealth -> Net worth as the prototype lays it out (the revamp, phase 5a;
// design/prototype screens-wealth.js heroCard, grownCard, assetsCard,
// liabilitiesCard). Its figures are lib/netWorthLedger.js's and the shared
// basis's; these check what the page shows of them and where it leads.
const writes = [];
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      update: (payload) => ({
        eq: (column, value) => {
          writes.push({ table, payload, value });
          return Promise.resolve({ error: null });
        },
      }),
    }),
  },
}));

const { default: NetWorth } = await import('./NetWorth');

const MEMBERS = [
  { id: 'm1', display_name: 'Alex' },
  { id: 'm2', display_name: 'Sam' },
];
const RECENT = '2026-11-02T09:00:00Z';
const account = (id, type, extra = {}) => ({ id, name: id, type, currency: 'AED', balance: 1000, is_shared: true, owner_member_id: null, archived_at: null, balance_as_of: RECENT, ...extra });
const holding = (id, asset_class, value_aed) => ({ id, name: id, asset_class, value_aed, is_shared: true, archived_at: null, priced_at: '2026-11-10T00:00:00Z', last_refreshed: '2026-11-10T00:00:00Z' });

function Where() {
  const location = useLocation();
  return (
    <>
      <output data-testid="where">{location.pathname + location.search}</output>
      <output data-testid="state">{JSON.stringify(location.state ?? null)}</output>
    </>
  );
}

function open(data, { me = MEMBERS[0], scope } = {}) {
  if (scope) window.localStorage.setItem('rokda.scope', scope);
  const reload = vi.fn().mockResolvedValue(undefined);
  const view = renderScreen(
    <MemoryRouter initialEntries={['/wealth']}>
      <Where />
      <NetWorth household={{ id: 'hh' }} me={me} members={MEMBERS} loading={false} data={{ accounts: [], netWorthSnapshots: [], holdings: [], transactions: [], reload, ...data }} />
    </MemoryRouter>,
  );
  return { ...view, reload };
}
const where = () => screen.getByTestId('where').textContent;
const region = (name) => screen.getByRole('region', { name });
async function click(el) {
  await act(async () => {
    fireEvent.click(el);
  });
}

beforeEach(() => {
  writes.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T12:00:00'));
});
afterEach(() => {
  vi.useRealTimers();
  window.localStorage.removeItem('rokda.scope');
  window.localStorage.removeItem('rokda:currency');
});

describe('Net worth: the hero', () => {
  // QA-08: the hero passed a signed figure to the magnitude formatter, so
  // −100 rendered as 100.
  it('keeps the figure’s sign', () => {
    open({ accounts: [account('Car loan', 'loan', { balance: 100 })] });
    expect(region('Net worth').querySelector('.nw-fig').textContent).toContain('−100');
    document.body.innerHTML = '';
    open({ accounts: [account('Savings', 'savings', { balance: 100 })] });
    const fig = region('Net worth').querySelector('.nw-fig').textContent;
    expect(fig).toContain('100');
    expect(fig).not.toMatch(/[−+]/);
  });

  it('says it is provisional while a balance isn’t confirmed, naming it with a way to confirm it', async () => {
    open({ accounts: [account('Savings', 'savings'), account('Wallet', 'cash', { balance_as_of: null })] });
    const hero = region('Net worth');
    expect(within(hero).getByText('Provisional')).toBeTruthy();
    expect(within(hero).getByText('Wallet · balance not confirmed')).toBeTruthy();
    await click(within(hero).getByRole('button', { name: 'Confirm Wallet' }));
    expect(where()).toBe('/wealth?account=Wallet');
  });

  it('gives the change this month and in 12 months, and the assets, liabilities and runway', () => {
    open({
      accounts: [account('Current', 'checking', { balance: 6000 }), account('Card', 'credit_card', { balance: 1000 })],
      netWorthSnapshots: [
        { snapshot_date: '2025-11-01', assets: 4000, liabilities: 0 },
        { snapshot_date: '2026-10-01', assets: 4500, liabilities: 0 },
      ],
      transactions: [
        { id: 't9', account_id: 'Current', amount: -1000, kind: 'expense', occurred_at: '2026-09-10', is_shared: true },
        { id: 't10', account_id: 'Current', amount: -1000, kind: 'expense', occurred_at: '2026-10-10', is_shared: true },
      ],
    });
    const hero = region('Net worth');
    expect(hero.textContent).toMatch(/▲ 500 this month · \+25% in 12 months/);
    const fig = (label) => within(hero).getByText(label, { selector: 'dt' }).closest('div').textContent;
    expect(fig('Assets')).toMatch(/6,000/);
    expect(fig('Liabilities')).toMatch(/−1,000/);
    expect(fig('Runway')).toMatch(/6 months/);
    expect(fig('Debt ratio')).toMatch(/17% healthy/);
  });
});

describe('Net worth: the insights', () => {
  it('waits for a closed month before saying what changed', () => {
    open({ accounts: [account('Current', 'checking')] });
    expect(within(region('What changed')).getByText(/Once a month is closed in Month end/)).toBeTruthy();
  });

  it('lists what moved since the last month closed with its parts, debt paid down as a gain', () => {
    open({
      accounts: [account('Current', 'checking', { balance: 6000 }), account('Car loan', 'loan', { balance: 8000 })],
      netWorthSnapshots: [{ snapshot_date: '2026-10-01', assets: 5000, liabilities: 10000, parts: { cash: 5000, loans: 10000 } }],
    });
    const card = region('What changed');
    expect(card.textContent).toMatch(/Since October 2026 closed/);
    const rows = within(card).getAllByRole('row').map((r) => r.textContent);
    expect(rows[1]).toMatch(/Loans · paid down.*\+2,000/);
    expect(rows[2]).toMatch(/Cash and bank.*\+1,000/);
    expect(rows[3]).toMatch(/Net worth.*\+3,000/);
  });

  it('says why it changed, with what the records do not explain on its own line', async () => {
    open({
      accounts: [account('Current', 'checking', { balance: 6300 })],
      netWorthSnapshots: [{ snapshot_date: '2026-10-31', created_at: '2026-11-01T08:00:00Z', assets: 5000, liabilities: 0, parts: { cash: 5000 } }],
      transactions: [
        { id: 't1', kind: 'income', amount: 1500, occurred_at: '2026-11-05', is_shared: true },
        { id: 't2', kind: 'expense', amount: -500, occurred_at: '2026-11-06', is_shared: true },
      ],
    });
    const card = region('What changed');
    await click(within(card).getByRole('button', { name: 'By cause' }));
    const rows = within(card).getAllByRole('row').map((r) => r.textContent);
    expect(rows[1]).toMatch(/Kept from income.*1,500 came in.*500 went out.*\+1,000/);
    expect(rows[2]).toMatch(/Not explained by the records.*\+300/);
    expect(rows[3]).toMatch(/Net worth.*\+1,300/);
  });

  it('keeps what changed to the household view', () => {
    open({ accounts: [account('Current', 'checking')], netWorthSnapshots: [{ snapshot_date: '2026-10-01', assets: 1, liabilities: 0, parts: { cash: 1 } }] }, { scope: 'me' });
    expect(within(region('What changed')).getByText(/switch to Both/)).toBeTruthy();
  });

  it('gives the next milestone, dated at the past year’s pace', () => {
    open({
      accounts: [account('Current', 'checking', { balance: 30000 })],
      netWorthSnapshots: [{ snapshot_date: '2026-05-01', assets: 18000, liabilities: 0 }],
    });
    const card = region('Next milestone');
    expect(card.textContent).toMatch(/50,000/);
    expect(card.textContent).toMatch(/20,000 to go/);
    expect(card.textContent).toMatch(/About Oct 2027, in 11 months, at the past year’s pace of 1,9\d\d a month/);
    expect(within(card).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('20');
  });

  it('promises no date without a closed month', () => {
    open({ accounts: [account('Current', 'checking', { balance: 30000 })] });
    expect(region('Next milestone').textContent).toMatch(/A date needs a closed month/);
  });
});

describe('Net worth: how it has grown', () => {
  it('says no month has been closed yet rather than promising history', () => {
    open({});
    expect(within(region('How it has grown')).getByText(/No month has been closed yet/)).toBeTruthy();
  });

  it('lists the months as a table, today first, each with its change', () => {
    open({
      accounts: [account('Current', 'checking', { balance: 62000 })],
      netWorthSnapshots: [
        { snapshot_date: '2026-07-01', assets: 90000, liabilities: 50000 },
        { snapshot_date: '2026-08-01', assets: 95000, liabilities: 48000 },
      ],
    });
    const grown = region('How it has grown');
    const rows = [...within(grown).getByText('History as a table').closest('details').querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent));
    expect(rows).toEqual([
      ['Today · live', '62,000', '0', '62,000', '+15,000'],
      ['Aug 26', '95,000', '−48,000', '47,000', '+7,000'],
      ['Jul 26', '90,000', '−50,000', '40,000', ''],
    ]);
  });

  it('offers to close the month just ended in Month end, and nothing once it is closed', () => {
    open({ accounts: [account('Current', 'checking')], netWorthSnapshots: [{ snapshot_date: '2026-09-01', assets: 1, liabilities: 0 }] });
    expect(within(region('How it has grown')).getByRole('link', { name: 'Close October' }).getAttribute('href')).toBe('/money?tab=monthend&month=2026-10');
    document.body.innerHTML = '';
    open({ accounts: [account('Current', 'checking')], netWorthSnapshots: [{ snapshot_date: '2026-10-01', assets: 1, liabilities: 0 }] });
    expect(screen.queryByRole('link', { name: /^Close / })).toBeNull();
  });

  it('keeps the household’s history for the household view', () => {
    open({ accounts: [account('Current', 'checking')], netWorthSnapshots: [{ snapshot_date: '2026-10-01', assets: 1, liabilities: 0 }] }, { scope: 'me' });
    expect(within(region('How it has grown')).getByText(/switch to Both/)).toBeTruthy();
  });
});

describe('Net worth: the ledger', () => {
  const ledger = () => ({
    accounts: [
      account('Current', 'checking', { balance: 30000 }),
      account('Savings', 'savings', { balance: 20000, is_shared: false, owner_member_id: 'm1' }),
      account('Wallet', 'cash', { balance_as_of: null }),
      account('Card', 'credit_card', { balance: 400, statement_day: 10, due_day: 25, credit_limit: 1000 }),
      account('Old', 'checking', { archived_at: '2026-06-01T00:00:00Z' }),
    ],
    holdings: [holding('Index fund', 'us_equity', 60000), holding('Gold', 'commodity', 10000)],
    transactions: [{ id: 't', account_id: 'Card', amount: -250, kind: 'expense', occurred_at: '2026-11-12', is_shared: true }],
  });

  it('lists the assets by type with each group’s total, the investments as one row, and the total', () => {
    open(ledger());
    const assets = region('Assets');
    const rows = [...assets.querySelectorAll('tbody tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim());
    expect(rows[0]).toMatch(/^Current accounts.*30,000$/);
    expect(rows.some((r) => /^Investments.*2 holdings.*70,000/.test(r))).toBe(true);
    expect(rows.at(-1)).toMatch(/^Total assets.*121,000$/);
    expect(within(assets).queryByText('Index fund')).toBeNull();
  });

  it('opens an account from its row, and the investments from theirs', async () => {
    open(ledger());
    await click(within(region('Assets')).getByRole('button', { name: 'Savings' }));
    expect(where()).toBe('/wealth?account=Savings');
    await click(within(region('Assets')).getByRole('button', { name: /^Investments/ }));
    expect(where()).toBe('/wealth?tab=investments');
  });

  // As the total counts it, so the ledger adds up to the figure above.
  it('marks a balance nobody confirmed, with Confirm, counting it as it stands', async () => {
    open(ledger());
    const row = within(region('Assets')).getByRole('button', { name: 'Wallet' }).closest('tr');
    expect(within(row).getByText('Not confirmed')).toBeTruthy();
    expect(row.textContent).toMatch(/1,000$/);
    await click(within(row).getByRole('button', { name: 'Confirm Wallet' }));
    expect(where()).toBe('/wealth?account=Wallet');
  });

  it('groups by owner from the header, shared first', async () => {
    open(ledger());
    await click(screen.getByRole('button', { name: 'By owner' }));
    const groups = [...region('Assets').querySelectorAll('tr.nw-group')].map((r) => r.cells[0].textContent);
    expect(groups).toEqual(['Shared', 'Alex', 'Invested']);
  });

  it('gives a card its cycle and the limit it has used, and the total owed', () => {
    open(ledger());
    const liabilities = region('Liabilities');
    const card = within(liabilities).getByRole('button', { name: 'Card' }).closest('tr');
    expect(card.textContent).toMatch(/250 this cycle · closes in 24d/);
    expect(card.textContent).toMatch(/25% of 1,000/);
    expect(card.textContent).toMatch(/−400/);
    expect([...liabilities.querySelectorAll('tbody tr')].at(-1).textContent).toMatch(/Total liabilities.*−400/);
  });

  it('folds the closed accounts away, each with Reopen', async () => {
    const { reload } = open(ledger());
    const fold = within(region('Liabilities')).getByText('Closed (1)').closest('details');
    await click(within(fold).getByRole('button', { name: 'Reopen' }));
    expect(writes).toEqual([{ table: 'accounts', payload: expect.objectContaining({ archived_at: null }), value: 'Old' }]);
    expect(reload).toHaveBeenCalled();
  });

  it('says what the assets are, in shares', () => {
    open(ledger());
    const legend = region('What the assets are').textContent;
    expect(legend).toMatch(/Cash 42%/);
    expect(legend).toMatch(/US equity 50%/);
    expect(legend).toMatch(/Commodity 8%/);
    expect(region('What the assets are').textContent).toMatch(/121,000 in all/);
    expect(region('What the assets are').textContent).toMatch(/100% within reach in days/);
  });

  it('adds an account from the header', async () => {
    open({});
    await click(screen.getByRole('button', { name: '+ Account' }));
    expect(where()).toBe('/wealth?account=new');
  });
});

// The outside review, E-03: a net worth worked out without the holdings (or
// accounts) that failed to load is not the household's.
describe('Net worth: a read that failed', () => {
  it('shows no total without its accounts and holdings', () => {
    open({ accounts: [account('Bank', 'checking')], errors: { holdings: 'timeout' }, loaded: { accounts: true } });
    expect(screen.getByText('Couldn’t load investments.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Net worth' })).toBeNull();
  });
});

// The fresh review of 5a.
describe('Net worth: after the fresh review', () => {
  const card = (id, extra = {}) => account(id, 'credit_card', { statement_day: 10, due_day: 25, credit_limit: 1000, ...extra });

  it('shows a card in credit as money held, so the liabilities add up to their total', () => {
    open({ accounts: [card('Owing', { balance: 1000 }), card('In credit', { balance: -500 })] });
    const liabilities = region('Liabilities');
    const owed = (name) => within(liabilities).getByRole('button', { name }).closest('tr').cells[3].textContent;
    expect(owed('Owing')).toBe('−1,000');
    expect(owed('In credit')).toBe('500');
    expect([...liabilities.querySelectorAll('tbody tr')].at(-1).textContent).toMatch(/Total liabilities.*−500$/);
    expect(within(region('Net worth')).getByText('Liabilities', { selector: 'dt' }).closest('div').textContent).toMatch(/−500$/);
  });

  it('owes nothing without a sign, and says a cycle of refunds is money back, closing today on the statement day', () => {
    vi.setSystemTime(new Date('2026-12-10T12:00:00'));
    open({ accounts: [card('Card', { balance: 0 })], transactions: [{ id: 'r', account_id: 'Card', amount: 120, kind: 'refund', occurred_at: '2026-12-01', is_shared: true }] });
    const row = within(region('Liabilities')).getByRole('button', { name: 'Card' }).closest('tr');
    expect(row.cells[3].textContent).toBe('0');
    expect(row.textContent).toMatch(/−120 this cycle · closes today/);
    expect(row.textContent).toMatch(/0% of 1,000/);
  });

  // The review of the whole revamp.
  it('says nothing of a card\'s cycle when the records never loaded, rather than 0 this cycle', () => {
    open({ accounts: [card('Card', { balance: 300 })], transactions: [], errors: { transactions: 'timeout' }, loaded: { accounts: true, holdings: true } });
    const row = within(region('Liabilities')).getByRole('button', { name: 'Card' }).closest('tr');
    expect(row.textContent).not.toMatch(/this cycle/);
  });

  it('says how long ago a card or loan balance was checked, as for the assets', () => {
    open({ accounts: [card('Card', { balance: 300, balance_as_of: '2026-08-01T08:00:00Z' })] });
    const row = within(region('Liabilities')).getByRole('button', { name: 'Card' }).closest('tr');
    expect(row.textContent).toMatch(/Checked \d+d ago/);
  });

  it('counts stale prices as Investments does: a failed feed, never one not yet valued', () => {
    const failing = (name) => ({ ...holding(name, 'us_equity', 1000), price_provider: 'feed', price_fetch_error: 'down', priced_at: new Date().toISOString() });
    const fresh = { ...holding('New fund', 'us_equity', 0), priced_at: null };
    open({ holdings: [failing('Failing fund'), failing('Other failing fund'), fresh] });
    const row = within(region('Assets')).getByRole('button', { name: /^Investments/ }).closest('tr');
    expect(row.textContent).toMatch(/2 stale prices/);
  });

  it('leaves sold holdings out of the investments row', () => {
    const sold = { ...holding('Sold fund', 'us_equity', 0), trades_version: 2, quantity: 0, priced_at: '2026-01-01T00:00:00Z', last_refreshed: '2026-01-01T00:00:00Z' };
    open({ holdings: [holding('Index fund', 'us_equity', 60000), sold] });
    const row = within(region('Assets')).getByRole('button', { name: /^Investments/ }).closest('tr');
    expect(row.textContent).toMatch(/1 holding/);
    expect(row.textContent).not.toMatch(/stale/);
  });

  it('confirms an unconfirmed card on its details', async () => {
    open({ accounts: [card('Card', { balance_as_of: null })] });
    await click(within(region('Net worth')).getByRole('button', { name: 'Confirm Card' }));
    expect(where()).toBe('/wealth?account=Card&view=details');
  });

  it('gives a card’s limit in the display currency', () => {
    window.localStorage.setItem('rokda:currency', 'USD');
    open({ accounts: [card('Card', { credit_limit: 3672.5 })], transactions: [{ id: 't', account_id: 'Card', amount: -367.25, kind: 'expense', occurred_at: '2026-11-12', is_shared: true }] });
    const row = within(region('Liabilities')).getByRole('button', { name: 'Card' }).closest('tr');
    expect(row.textContent).toMatch(/10% of 1,000/);
  });

  it('says a limit in another currency can’t be compared with AED spending', () => {
    open({ accounts: [card('Dollars', { currency: 'USD', balance: 100, balance_aed: 367 })] });
    const row = within(region('Liabilities')).getByRole('button', { name: 'Dollars' }).closest('tr');
    expect(row.textContent).toMatch(/USD 1,000 limit · not comparable with AED spending/);
  });

  // Opened from the page, so closing it goes back rather than leaving an
  // entry behind for Back to land on.
  it('opens an account as a step Back can undo', async () => {
    open({ accounts: [account('Current', 'checking')] });
    await click(within(region('Assets')).getByRole('button', { name: 'Current' }));
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ drawer: true });
  });
});

// The minor findings 5a left for later (SHR-387).
describe('Net worth: the findings left for later', () => {
  const card = (id, extra = {}) => account(id, 'credit_card', { statement_day: 10, due_day: 25, credit_limit: 1000, ...extra });
  const readout = () => region('How it has grown').querySelector('.nw-readout').textContent;

  it('counts one account as one', () => {
    open({ accounts: [account('Current', 'checking'), card('Card')] });
    expect(region('Assets').textContent).toMatch(/1 account(?!s)/);
    expect(region('Liabilities').textContent).toMatch(/1 account(?!s)/);
  });

  it('says there are no assets yet, not no accounts, beside a listed card', () => {
    open({ accounts: [card('Card')] });
    expect(screen.getByText('No assets yet')).toBeTruthy();
    expect(screen.queryByText('No accounts yet')).toBeNull();
  });

  it('says the month just ended is not closed when only holdings are in view, without offering to close it', () => {
    open({
      holdings: [holding('Index fund', 'equity', 5000)],
      netWorthSnapshots: [
        { snapshot_date: '2026-08-01', assets: 1, liabilities: 0 },
        { snapshot_date: '2026-09-01', assets: 2, liabilities: 0 },
      ],
    });
    expect(readout()).toBe('October is not closed');
    expect(screen.queryByRole('link', { name: /^Close / })).toBeNull();
  });

  it('names an older month that was never closed, rather than every month closed', () => {
    open({
      accounts: [account('Current', 'checking')],
      netWorthSnapshots: [
        { snapshot_date: '2026-08-01', assets: 1, liabilities: 0 },
        { snapshot_date: '2026-10-01', assets: 2, liabilities: 0 },
      ],
    });
    expect(readout()).toBe('September is not closed');
  });

  // Its month alone would read as the latest one of that name (SHR-481).
  it('gives the year of a skipped month 12 months old or more, and only of that one', () => {
    const months = (from, count, skip) =>
      Array.from({ length: count }, (_, i) => isoDay(new Date(2025, from + i, 1)))
        .filter((d) => !skip.includes(d))
        .map((snapshot_date) => ({ snapshot_date, assets: 1, liabilities: 0 }));
    const show = (skip) => open({ accounts: [account('Current', 'checking')], netWorthSnapshots: months(0, 22, skip) });
    const { unmount } = show(['2025-11-01']);
    expect(readout()).toBe('November 2025 is not closed');
    unmount();
    show(['2025-02-01', '2025-12-01']);
    expect(readout()).toBe('February 2025 and December are not closed');
  });

  it('labels the chart’s months, Today last', () => {
    open({
      accounts: [account('Current', 'checking')],
      netWorthSnapshots: ['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01'].map((snapshot_date) => ({ snapshot_date, assets: 1, liabilities: 0 })),
    });
    const labels = [...region('How it has grown').querySelectorAll('svg text')].map((t) => t.textContent);
    expect(labels).toEqual(['Jun 26', 'Sep 26', 'Today']);
  });

  it('says the change reaches back past the month just ended when that month isn’t closed', () => {
    open({ accounts: [account('Current', 'checking', { balance: 6000 })], netWorthSnapshots: [{ snapshot_date: '2026-09-01', assets: 5000, liabilities: 0 }] });
    expect(region('Net worth').textContent).toMatch(/▲ 1,000 since September closed/);
  });

  it('says a balance with no rate to AED is not counted, on the row', () => {
    open({ accounts: [account('Euros', 'savings', { currency: 'EUR', balance: 500 })] });
    const row = within(region('Assets')).getByRole('button', { name: 'Euros' }).closest('tr');
    expect(row.textContent).toMatch(/no EUR rate, so not counted/);
    expect(row.cells[3].querySelector('[title]')).toBeNull();
  });

  it('gives no limit used from a balance nobody confirmed', () => {
    open({ accounts: [card('Card', { statement_day: null, balance: 400, balance_as_of: null })] });
    const row = within(region('Liabilities')).getByRole('button', { name: 'Card' }).closest('tr');
    expect(row.textContent).toMatch(/1,000 limit · balance not confirmed/);
    expect(within(row).queryByRole('progressbar')).toBeNull();
  });

  it('opens a closed account’s drawer from its name', async () => {
    open({ accounts: [account('Old savings', 'savings', { archived_at: '2026-01-01T00:00:00Z' })] });
    await click(screen.getByRole('button', { name: 'Old savings' }));
    expect(where()).toBe('/wealth?account=Old+savings');
  });
});
