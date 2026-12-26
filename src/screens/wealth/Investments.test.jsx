import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { renderScreen } from '../../test/renderScreen';
import { householdToday } from '../../lib/day';

// Wealth -> Investments as the prototype lays it out (the revamp, phase 5b;
// design/prototype invKpis, invChart, allocationCard, holdingsCard). The
// holding drawer is HoldingDrawer.test.jsx's.

// Any write at all would be a defect here, so the mock records every call.
const writes = [];
let invoke = async () => ({ data: { ok: true }, error: null });
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    functions: { invoke: (...args) => invoke(...args) },
    from(table) {
      const record = (op) => (payload) => {
        writes.push({ table, op, payload });
        return { eq: async () => ({ error: null }) };
      };
      return { update: record('update'), insert: record('insert'), upsert: record('upsert'), delete: record('delete') };
    },
  },
}));

const { default: Investments } = await import('./Investments');

afterEach(() => {
  writes.length = 0;
  invoke = async () => ({ data: { ok: true }, error: null });
  vi.unstubAllEnvs();
});

const MEMBERS = [{ id: 'm1', display_name: 'Alex' }];
const VWRA = { id: 'h1', name: 'VWRA', asset_class: 'intl_equity', currency: 'USD', is_shared: true, value_aed: 10_000, priced_at: '2026-01-01T00:00:00Z', sector: 'broad' };
const AAPL = {
  id: 'h2', name: 'AAPL', asset_class: 'us_equity', currency: 'USD', is_shared: false, owner_member_id: 'm1', value_aed: 20000, invested_value_aed: 15000,
  quantity: 10, avg_price: 408.5, current_price: 544.6, day_change_pct: 2, priced_at: `${householdToday()}T08:00:00Z`, price_provider: 'twelvedata', price_symbol: 'AAPL', sector: 'technology',
};

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}
const where = () => screen.getByTestId('where').textContent;

function render(holdings, extra = {}, household = { id: 'h' }) {
  const reload = vi.fn().mockResolvedValue(undefined);
  const utils = renderScreen(
    <MemoryRouter initialEntries={['/wealth?tab=investments']}>
      <Where />
      <Investments household={household} members={MEMBERS} me={MEMBERS[0]} loading={false} reloadHousehold={vi.fn()} data={{ holdings, holdingHistory: [], reload, ...extra }} />
    </MemoryRouter>,
  );
  return { ...utils, reload };
}
const kpi = (label) => screen.getByText(label, { selector: 'dt' }).closest('.ds-kpi');
const tableNames = () => [...document.querySelectorAll('.inv-row .inv-name')].map((b) => b.textContent);

// QA-04 / SHR-245: the Refresh button only stamped last_refreshed. It never
// fetched a price, but the staleness detector read that field, so pressing it
// dismissed the warning without repricing anything.
describe('Investments: the prices', () => {
  // The tab's own Reload did what the page's Refresh does; it is gone, and
  // the only button here fetches prices. Nothing on the tab writes a
  // valuation date without fetching one.
  it('has no re-read of its own besides the page Refresh, and writes nothing on its own', () => {
    render([VWRA]);
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh prices' })).toBeTruthy();
    expect(writes).toEqual([]);
  });

  // The stamp's pop-over holds what the footer notes used to say.
  it('says, behind the Prices stamp, how old the prices are and that reloading is not a repricing', () => {
    render([VWRA, AAPL]);
    expect(screen.queryByText(/does not fetch prices/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(screen.getByText(/does not fetch prices/)).toBeTruthy();
    expect(screen.getByText(/Oldest valuation 1 Jan/)).toBeTruthy();
    expect(screen.getByText(/1 holding on a live feed/)).toBeTruthy();
  });

  it('counts the stale prices beside the stamp, and opens the first', () => {
    render([VWRA, AAPL]);
    fireEvent.click(screen.getByRole('button', { name: '1 stale price: open VWRA' }));
    expect(where()).toBe('/wealth?tab=investments&holding=h1');
  });

  it('says a refresh that failed in a banner, with Try again', async () => {
    invoke = async () => ({ data: null, error: { message: 'Feed unreachable' } });
    const { reload } = render([VWRA, AAPL]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh prices' }));
    });
    const banner = screen.getByRole('alert');
    expect(banner.textContent).toContain('Couldn’t refresh prices: Feed unreachable');
    invoke = async () => ({ data: { ok: true }, error: null });
    await act(async () => {
      fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('names the holdings whose feed failed', () => {
    render([VWRA, { ...AAPL, price_fetch_error: 'Not found' }]);
    expect(document.querySelector('.ds-banner-warn').textContent).toContain('AAPL didn’t refresh, so its price may be old.');
  });
});

describe('Investments: the figures', () => {
  it('shows Value, Invested, Profit not yet taken, Profit on sales this year and Change today', () => {
    render([AAPL]);
    expect([...document.querySelectorAll('.ds-kpi dt')].map((d) => d.textContent)).toEqual(['Value', 'Invested', 'Profit not yet taken', 'Profit on sales this year', 'Change today']);
    expect(kpi('Value').textContent).toContain('20,000');
    expect(kpi('Profit not yet taken').textContent).toContain('+5,000');
    expect(kpi('Profit not yet taken').textContent).toContain('33.3% on cost');
  });

  // A never-valued holding counts its placeholder 0 (QA #6): the total says
  // it leaves that holding out.
  it('says the value leaves out a holding not valued yet', () => {
    render([AAPL, { ...VWRA, value_aed: 0, priced_at: null }]);
    expect(kpi('Value').textContent).toContain('1 not valued yet');
  });
});

describe('Investments: the holdings table', () => {
  it('lists the holdings largest first, each opening its drawer through the address', () => {
    render([VWRA, AAPL]);
    expect(tableNames()).toEqual(['AAPL', 'VWRA']);
    fireEvent.click(screen.getByRole('button', { name: 'AAPL' }));
    expect(where()).toBe('/wealth?tab=investments&holding=h2');
  });

  it('gives the owner once, as an avatar, not again under the name', () => {
    render([AAPL]);
    const nameCell = screen.getByRole('button', { name: 'AAPL' }).closest('td');
    expect(nameCell.textContent).not.toMatch(/Alex/);
    expect(screen.getAllByRole('img', { name: 'Alex' })).toHaveLength(1);
  });

  it('labels Invested and Value with the display currency, and gives each holding its share of the total', () => {
    render([AAPL]);
    expect(screen.getByRole('columnheader', { name: 'Invested (AED)' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Value (AED)' })).toBeTruthy();
    expect(screen.getByText('100% of total')).toBeTruthy();
  });

  it('gives prices in the holding’s currency, and says which are typed by hand', () => {
    render([AAPL, { ...VWRA, current_price: 98.2 }]);
    const [aapl, vwra] = document.querySelectorAll('.inv-row');
    expect(aapl.textContent).toContain('544.60USD');
    expect(vwra.textContent).toContain('manual');
  });

  it('marks a stale price and a share with no sector', () => {
    render([{ ...AAPL, sector: null, price_fetch_error: 'Not found' }]);
    const row = document.querySelector('.inv-row');
    expect(within(row).getByText('Stale price')).toBeTruthy();
    expect(within(row).getByText('Untagged')).toBeTruthy();
  });
});

// The map (docs/decisions.md, "The holdings are a map first").
describe('Investments: the map', () => {
  const MSFT = { ...AAPL, id: 'h7', name: 'MSFT', value_aed: 9700, invested_value_aed: 12000, day_change_pct: -3 };
  const RISING = { ...AAPL, value_aed: 20400, invested_value_aed: 10000, day_change_pct: 2 };
  const map = () => screen.getByRole('region', { name: 'Everything you hold' });
  const tiles = () => within(map()).getAllByRole('button', { name: /, AED / }).map((b) => b.getAttribute('aria-label'));

  it('has a tile for each holding with its worth and its move, today or since it was bought', () => {
    render([RISING, MSFT]);
    expect(tiles()).toEqual(['AAPL, AED 20,400, +2.00% today', 'MSFT, AED 9,700, −3.00% today']);
    expect(map().textContent).toMatch(/▲ \+100 \(\+0\.33%\) today\. Helped most: AAPL \+400\. Held back by: MSFT −300\./);
    fireEvent.click(within(map()).getByRole('button', { name: 'Since bought' }));
    expect(tiles()[0]).toBe('AAPL, AED 20,400, +104.0% since bought');
    expect(map().textContent).toMatch(/since you bought them\. Helped most: AAPL \+10,400\. Held back by: MSFT −2,300/);
  });

  it('opens on each one’s whole gain when no price has moved today, and opens a holding from its tile', () => {
    render([{ ...RISING, day_change_pct: null }]);
    expect(within(map()).getByRole('button', { name: 'Since bought' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(map()).getByRole('button', { name: /^AAPL, AED/ }));
    expect(screen.getByTestId('where').textContent).toContain('holding=');
  });

  it('is of the group chosen', () => {
    render([RISING, { ...MSFT, asset_class: 'india_equity' }]);
    fireEvent.click(screen.getByRole('button', { name: 'India' }));
    expect(tiles()).toHaveLength(1);
  });
});

describe('Investments: the table', () => {
  it('sorts by value, by profit and by today, most first and then least, with no figure last', () => {
    render([{ ...AAPL, id: 'a', name: 'A', value_aed: 300, invested_value_aed: 200, day_change_pct: -1 }, { ...AAPL, id: 'b', name: 'B', value_aed: 200, invested_value_aed: 100, day_change_pct: 3 }, { ...AAPL, id: 'c', name: 'C', value_aed: 100, invested_value_aed: 200, day_change_pct: null }]);
    const names = () => [...document.querySelectorAll('.inv-name')].map((b) => b.textContent);
    const table = document.querySelector('.inv-table');
    expect(names()).toEqual(['A', 'B', 'C']);
    fireEvent.click(within(table).getByRole('button', { name: /^Profit/ }));
    expect(names()).toEqual(['B', 'A', 'C']);
    fireEvent.click(within(table).getByRole('button', { name: /^Today/ }));
    expect(names()).toEqual(['B', 'A', 'C']);
    fireEvent.click(within(table).getByRole('button', { name: /^Today/ }));
    expect(names()).toEqual(['A', 'B', 'C']);
    expect(within(table).getByRole('columnheader', { name: /^Today/ }).getAttribute('aria-sort')).toBe('ascending');
  });
});

describe('Investments: Allocation', () => {
  it('stacks the holdings by asset class, with the largest concentration and its cap', () => {
    render([VWRA, AAPL], {}, { id: 'h', concentration_cap_pct: 25 });
    expect(screen.getByRole('img', { name: /By asset class/ })).toBeTruthy();
    expect(screen.getByText('Above 25% cap')).toBeTruthy();
  });

  // Of everything invested, so only when nothing is filtered out.
  it('leaves the concentration out while a group is chosen', () => {
    render([VWRA, AAPL], {}, { id: 'h', concentration_cap_pct: 25 });
    fireEvent.click(screen.getByRole('button', { name: 'Global' }));
    expect(screen.queryByText(/Largest concentration/)).toBeNull();
  });
});

// The fresh review of B-06: a day that leaves out a holding held then, for
// want of a recorded value, says which, rather than drawing a dip unexplained.
describe('Investments: Value over time', () => {
  const dayAgo = (n) => new Date(Date.parse(`${householdToday()}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
  const vwra = { ...VWRA, created_at: '2020-01-01T00:00:00Z' };

  it('marks a partial history, naming the holdings some days leave out', () => {
    const aapl = { ...AAPL, created_at: '2020-01-01T00:00:00Z' };
    const history = [
      { holding_id: 'h1', as_of: dayAgo(300), value_aed: 9000 },
      { holding_id: 'h1', as_of: dayAgo(0), value_aed: 10000 },
      { holding_id: 'h2', as_of: dayAgo(0), value_aed: 20000 },
    ];
    render([vwra, aapl], { holdingHistory: history });
    fireEvent.click(screen.getByRole('button', { name: '5Y' }));
    expect(screen.getByText('Partial history')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'About Partial history' }));
    expect(screen.getByText(/Some days leave out AAPL, which had no value recorded then/)).toBeTruthy();
    // One explanation beside the title, holding both of the chart's caveats.
    expect(screen.getByText(/money added or withdrawn/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'About Value over time' })).toBeNull();
  });

  // The fresh review of PR 5: a pick kept its position in another range, so
  // another day read as the one picked. A new range starts at today's point
  // (and round 2's E2-4: a pick past the end of a shorter range took the tab
  // down).
  it('reads a day picked, and goes back to today when the range changes', () => {
    const history = [1500, 1200, 900, 600, 300, 120, 60, 30, 3, 1].map((n, i) => ({ holding_id: 'h1', as_of: dayAgo(n), value_aed: 9000 + i * 100 }));
    render([vwra], { holdingHistory: history });
    fireEvent.click(screen.getByRole('button', { name: '5Y' }));
    // The change over the range first, then today's value.
    expect(document.querySelector('.inv-readout').textContent).toMatch(/^(Change|No|Not).*Today/);
    const chart = () => screen.getByRole('group', { name: /Value of the investments/ });
    const read = () => document.querySelector('.inv-chart [role="status"]').textContent;
    expect(read()).toBe('');
    // From day to day recorded, over the days between with nothing.
    fireEvent.keyDown(chart(), { key: 'ArrowLeft' });
    expect(read()).toContain('9,900');
    fireEvent.keyDown(chart(), { key: 'ArrowLeft' });
    expect(read()).toContain('9,800');
    fireEvent.click(screen.getByRole('button', { name: '1W' }));
    expect(read()).toBe('');
    expect(chart()).toBeTruthy();
  });

  it('says why there is no change for the range', () => {
    render([vwra]);
    expect(document.querySelector('.inv-readout').textContent).toContain('No valuation history yet');
  });
});

// SHR-371: a holding sold down to nothing keeps its record, apart from the
// holdings still held, and what sales made has a figure of its own.
describe('Investments: sold-out holdings and profit on sales', () => {
  const YEAR = Number(householdToday().slice(0, 4));
  const SOLD = { id: 'h3', name: 'ABC', asset_class: 'us_equity', currency: 'USD', is_shared: false, owner_member_id: 'm1', value_aed: 0, quantity: 0, avg_price: 110, trades_version: 4, priced_at: '2026-09-09T00:00:00Z' };
  const RUPEE = { ...SOLD, id: 'h4', name: 'XYZ', currency: 'INR', asset_class: 'india_equity', quantity: 5, value_aed: 1000 };
  const sale = (id, holding, day, realised, extra = {}) => ({
    id, holding_id: holding.id, kind: 'sell', trade_date: day, traded_at: null, created_at: `${day}T10:00:00Z`,
    units: 1, price: 150, fees: 0, tax_withheld: 0, tax_to_confirm: false, realised, ...extra,
  });
  const withTrades = (holdings, holdingTrades = [], household = { id: 'h' }) => render(holdings, { holdingTrades, fxRateHistory: [] }, household);
  const sold = () => document.querySelector('.inv-sold');

  it('folds a sold-out holding under Sold, apart from the table, opening it from there', () => {
    withTrades([AAPL, SOLD], [sale('t1', SOLD, `${YEAR}-01-15`, 100)]);
    expect(tableNames()).toEqual(['AAPL']);
    expect(screen.getByText('Sold (1)')).toBeTruthy();
    expect(sold().textContent).toContain(`Alex · sold out on 15 Jan ${YEAR}`);
    fireEvent.click(within(sold()).getByRole('button', { name: /ABC/ }));
    expect(where()).toBe('/wealth?tab=investments&holding=h3');
  });

  it('moves a holding bought again from Sold back to the table', () => {
    withTrades([AAPL, { ...SOLD, quantity: 4, value_aed: 2000 }], [sale('t1', SOLD, `${YEAR}-01-15`, 100)]);
    expect(tableNames()).toEqual(['AAPL', 'ABC']);
    expect(screen.queryByText(/^Sold \(/)).toBeNull();
  });

  it('shows what sales made this year in AED, and how many', () => {
    withTrades([AAPL, SOLD], [sale('t1', SOLD, `${YEAR}-01-15`, 100)]);
    // A dollar profit at the peg: 100 × 3.6725, shown whole like its neighbours.
    expect(kpi('Profit on sales this year').textContent).toContain('+367');
    expect(kpi('Profit on sales this year').textContent).toContain('1 sale');
  });

  it("says what tax took, and how many sales still wait for the broker's tax", () => {
    withTrades([AAPL, RUPEE], [sale('t1', RUPEE, `${YEAR}-01-15`, 2300, { tax_withheld: 230 }), sale('t2', RUPEE, `${YEAR}-01-16`, 230, { tax_to_confirm: true })], { id: 'h', inr_per_aed: 23 });
    const stat = kpi('Profit on sales this year').textContent;
    expect(stat).toContain('+110');
    expect(stat).toContain('after tax +100');
    expect(stat).toContain('1 awaiting the broker’s tax');
  });

  it('leaves out a sale from last year', () => {
    withTrades([AAPL, SOLD], [sale('t1', SOLD, `${YEAR - 1}-12-31`, 100)]);
    expect(kpi('Profit on sales this year').textContent).toContain('None');
  });

  it("says when this year's profit on sales is not known", () => {
    withTrades([AAPL, RUPEE], [sale('t1', RUPEE, `${YEAR}-01-15`, 2300)]);
    expect(kpi('Profit on sales this year').textContent).toContain('a rupee sale has no exchange rate');
  });

  it('says so when trades could not be loaded, instead of none this year', () => {
    render([AAPL, SOLD], { holdingTrades: [], fxRateHistory: [], errors: { holdingTrades: new Error('timeout') }, loaded: {} });
    const stat = kpi('Profit on sales this year').textContent;
    expect(stat).toContain('couldn’t load trades.');
    expect(stat).not.toContain('None');
  });

  it("withholds a rupee sale's profit when exchange rates could not be loaded", () => {
    render([AAPL, RUPEE], { holdingTrades: [sale('t1', RUPEE, `${YEAR}-01-15`, 2300)], fxRateHistory: [], errors: { fxRateHistory: new Error('timeout') }, loaded: { holdingTrades: true } }, { id: 'h', inr_per_aed: 23 });
    expect(kpi('Profit on sales this year').textContent).toContain('couldn’t load exchange-rate history.');
  });

  it('still shows what sales made, and the Sold fold, when every holding in view is sold', () => {
    withTrades([SOLD], [sale('t1', SOLD, `${YEAR}-01-15`, 100)]);
    expect(screen.getByText('No holdings')).toBeTruthy();
    expect(kpi('Profit on sales this year').textContent).toContain('+367');
    expect(screen.getByText('Sold (1)')).toBeTruthy();
  });
});

describe('Investments: nothing to show', () => {
  it('offers to add a first holding', () => {
    render([]);
    expect(screen.getByText('No holdings')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a holding' }));
    expect(where()).toBe('/wealth?tab=investments&holding=new');
  });

  // Round 2 of the outside review, E2-3: holdings that never loaded are not
  // "No holdings", which invited adding them a second time.
  it('says holdings that never loaded could not load, and offers to try again', () => {
    const { reload } = render([], { errors: { holdings: 'network' }, loaded: {} });
    expect(screen.getByText('Couldn’t load investments.')).toBeTruthy();
    expect(screen.queryByText('No holdings')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalled();
  });
});

// The minor findings 5b left for later (SHR-387).
describe('Investments: the findings left for later', () => {
  const press = (el) => act(async () => fireEvent.click(el));

  it('says the exchange rates failed on their own, not as a failed price refresh', async () => {
    invoke = async () => ({ data: { ok: true, fx: { ok: false, error: 'rate feed down' } }, error: null });
    render([VWRA, AAPL]);
    await press(screen.getByRole('button', { name: 'Refresh prices' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.ds-banner').textContent).toContain('The exchange rates didn’t refresh: rate feed down. Rupee holdings are valued at the last rate.');
  });

  it('keeps Try again from starting a second refresh while one runs', async () => {
    // A feed that failed last time puts up a warning with Try again, and the
    // warning stays while the retry runs.
    const failing = { ...AAPL, price_fetch_error: 'symbol not found' };
    render([VWRA, failing]);
    let finish;
    let calls = 0;
    invoke = () => {
      calls += 1;
      return new Promise((resolve) => (finish = () => resolve({ data: { ok: true }, error: null })));
    };
    await press(within(document.querySelector('.ds-banner')).getByRole('button', { name: 'Try again' }));
    const busy = within(document.querySelector('.ds-banner')).getByRole('button', { name: 'Trying again…' });
    expect(busy.disabled).toBe(true);
    await press(busy);
    expect(calls).toBe(1);
    await act(async () => finish());
  });

  // A valuation typed by hand is stored as midnight UTC, the evening before in
  // New York (SHR-473).
  it.each(['America/New_York', 'Asia/Dubai'])('names an older valuation with its year, by its Dubai day in %s', (zone) => {
    vi.stubEnv('TZ', zone);
    render([{ ...VWRA, priced_at: '2025-03-12T00:00:00Z' }]);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(screen.getByText(/Oldest valuation 12 Mar 2025/)).toBeTruthy();
  });

  it('says "have" for more than one holding with no value from the range’s start', () => {
    const history = [{ holding_id: 'h9', as_of: '2026-01-01', value_aed: 5 }];
    render([VWRA, { ...AAPL, id: 'h3', name: 'MSFT' }, { ...VWRA, id: 'h9', name: 'Bonds' }], { holdingHistory: history });
    expect(document.querySelector('.inv-readout').textContent).toContain('VWRA and MSFT have no value from then.');
  });

  it('counts every untagged holding, valued or not, as the table’s chips do', () => {
    const untagged = (id, extra = {}) => ({ ...AAPL, id, name: id, sector: null, ...extra });
    render([untagged('Valued'), untagged('Unvalued', { priced_at: null, value_aed: 0 }), VWRA]);
    expect(screen.getAllByText('Untagged')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '2 untagged' })).toBeTruthy();
  });

  it('leaves a holding with no confirmed valuation out of Allocation, as the Value figure does', () => {
    render([VWRA, { ...AAPL, priced_at: null }]);
    expect(kpi('Value').textContent).toMatch(/10,000/);
    expect(screen.getByRole('img', { name: /By asset class, AED 10,000 in all/ })).toBeTruthy();
    expect(document.querySelector('.inv-alloc').textContent).not.toMatch(/US/);
    // Nor is it on the map.
    expect(screen.queryByRole('button', { name: /^AAPL, AED/ })).toBeNull();
  });

  it('gives a sold holding’s profit with its currency', () => {
    const sold = { ...AAPL, id: 'h4', name: 'Sold co', quantity: 0, value_aed: 0, trades_version: 2 };
    const day = `${householdToday().slice(0, 4)}-01-15`;
    const trade = { id: 't1', holding_id: 'h4', kind: 'sell', trade_date: day, traded_at: null, created_at: `${day}T10:00:00Z`, units: 1, price: 150, fees: 0, tax_withheld: 0, tax_to_confirm: false, realised: 100 };
    render([VWRA, sold], { holdingTrades: [trade], fxRateHistory: [] });
    expect(document.querySelector('.inv-sold-made').textContent).toBe('AED+367 profit');
  });

  it('labels the chart’s days, Today last', () => {
    const history = ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22'].map((as_of) => ({ holding_id: 'h1', as_of, value_aed: 9000 }));
    render([VWRA], { holdingHistory: history });
    const labels = [...document.querySelectorAll('.inv-chart svg text')].map((t) => t.textContent);
    expect(labels.at(-1)).toBe('Today');
    expect(labels.length).toBeGreaterThan(1);
  });
});

// SHR-430: a refresh that ran but didn't save, or didn't reach, a price says
// which; one that couldn't read the holdings is a failed refresh; and the
// page stops waiting rather than staying on "Refreshing…".
describe('Investments: a refresh says what failed', () => {
  const press = (el) => act(async () => fireEvent.click(el));
  const refresh = () => press(screen.getByRole('button', { name: 'Refresh prices' }));
  const answer = (holdings) => {
    invoke = async () => ({ data: { fx: { ok: true }, holdings: { ok: true, updated: 0, failed: 0, notSaved: [], notReached: [], ...holdings } }, error: null });
  };

  it('asks the price feed to answer within 150 seconds', async () => {
    const calls = [];
    invoke = async (...args) => {
      calls.push(args);
      return { data: { ok: true }, error: null };
    };
    render([VWRA, AAPL]);
    await refresh();
    expect(calls).toEqual([['price-refresh', { timeout: 150000 }]]);
  });

  it('says the holdings couldn’t be read as a failed refresh', async () => {
    answer({ ok: false, error: 'permission denied' });
    render([VWRA, AAPL]);
    await refresh();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t refresh prices: permission denied.');
  });

  it('names the prices that came in but weren’t saved', async () => {
    answer({ failed: 1, notSaved: [AAPL.id] });
    render([VWRA, AAPL]);
    await refresh();
    expect(document.querySelector('.ds-banner-warn').textContent).toContain('AAPL came in but wasn’t saved, so its last saved price is shown.');
  });

  it('names the holdings a refresh didn’t reach', async () => {
    answer({ notReached: [VWRA.id, AAPL.id] });
    render([VWRA, AAPL]);
    await refresh();
    expect(document.querySelector('.ds-banner-warn').textContent).toContain('VWRA and AAPL weren’t reached in time; the next refresh starts with them.');
  });

  // SHR-455: every kind of failure is named, not only the first.
  const banners = () => [...document.querySelectorAll('.ds-banner')].map((b) => b.querySelector('.ds-banner-text').textContent);

  it('names every kind of failure a refresh hit, in order, with one Try again', async () => {
    const holding = (id, extra) => ({ ...AAPL, id, name: id, ...extra });
    // A price that wasn't saved leaves its error on the holding, and one not
    // reached keeps an old error: each is named once, for what this refresh did.
    const list = [
      holding('Unsaved', { price_fetch_error: 'Price came in but wasn’t saved: refused' }),
      holding('Unreached', { price_fetch_error: 'an older failure' }),
      holding('Failing', { price_fetch_error: 'symbol not found' }),
    ];
    invoke = async () => ({
      data: { fx: { ok: false, error: 'rate feed down', lastRateInUse: true }, holdings: { ok: true, notSaved: ['Unsaved'], notReached: ['Unreached'] } },
      error: null,
    });
    render(list);
    await refresh();
    expect(banners()).toEqual([
      'Unsaved came in but wasn’t saved, so its last saved price is shown.',
      'The exchange rates didn’t refresh: rate feed down. Rupee holdings are valued at the last rate.',
      'Unreached wasn’t reached in time; the next refresh starts with it.',
      'Failing didn’t refresh, so its price may be old.',
    ]);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('names failed exchange rates beside a refresh that couldn’t read the holdings', async () => {
    invoke = async () => ({ data: { fx: { ok: false, error: 'rate feed down' }, holdings: { ok: false, error: 'permission denied' } }, error: null });
    render([VWRA, AAPL]);
    await refresh();
    expect(banners()).toHaveLength(2);
    expect(banners()[0]).toContain('Couldn’t refresh prices: permission denied.');
    expect(banners()[1]).toContain('The exchange rates didn’t refresh: rate feed down.');
  });

  it('doesn’t say the last rate is in use when only the history missed the day’s rate', async () => {
    invoke = async () => ({ data: { fx: { ok: false, error: 'the day’s rate wasn’t kept in the history: refused', lastRateInUse: false }, holdings: { ok: true } }, error: null });
    render([VWRA, AAPL]);
    await refresh();
    expect(banners()).toEqual(['The exchange rates refreshed, but the day’s rate wasn’t kept in the history: refused.']);
  });
});
