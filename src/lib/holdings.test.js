import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { costFromUnits, historyPoints, holdingGain, isClosedHolding, largestConcentration, portfolioDayChange, portfolioInvestedAndGain, portfolioSeries, portfolioValueChange } from './holdings';

describe('portfolioDayChange', () => {
  it('weights each holding change by its value, not a flat average', () => {
    const holdings = [
      { id: 'h1', value_aed: 20000, day_change_pct: 10, is_shared: true },
      { id: 'h2', value_aed: 1000, day_change_pct: -50, is_shared: true },
    ];
    const result = portfolioDayChange(holdings, null);
    expect(result.available).toBe(true);
    // h1: prev ~18181.8, gained ~1818.2. h2: prev 2000, lost 1000.
    expect(result.absolute).toBeCloseTo(818.2, 0);
  });

  it('excludes holdings with no day_change_pct rather than treating them as flat', () => {
    const holdings = [
      { id: 'h1', value_aed: 10000, day_change_pct: 5, is_shared: true },
      { id: 'h2', value_aed: 50000, day_change_pct: null, is_shared: true },
    ];
    const result = portfolioDayChange(holdings, null);
    expect(result.available).toBe(true);
    expect(result.absolute).toBeCloseTo(476.19, 1);
  });

  it('is unavailable when nothing has a day change yet', () => {
    const result = portfolioDayChange([{ id: 'h1', value_aed: 100, day_change_pct: null, is_shared: true }], null);
    expect(result.available).toBe(false);
  });
});

describe('portfolioInvestedAndGain', () => {
  // priced_at is on every fixture here on purpose. It was backfilled for every
  // legacy row (docs/holdings-priced-at-migration.md), so null genuinely means
  // "never valued" rather than "old row" -- and a fixture without it is now a
  // holding awaiting its first valuation, which is a different case with its
  // own tests below.
  const PRICED = '2026-09-01T00:00:00Z';

  it('sums invested and P&L across holdings that actually carry a cost basis', () => {
    const holdings = [
      { id: 'h1', value_aed: 12000, invested_value_aed: 10000, is_shared: true, priced_at: PRICED },
      { id: 'h2', value_aed: 5000, invested_value_aed: 4000, is_shared: true, priced_at: PRICED },
    ];
    const result = portfolioInvestedAndGain(holdings, null);
    expect(result).toMatchObject({ available: true, invested: 14000, absolute: 3000 });
    expect(result.pct).toBeCloseTo(3000 / 14000, 5);
  });

  it('excludes holdings with no real invested figure rather than guessing', () => {
    const holdings = [
      { id: 'h1', value_aed: 12000, invested_value_aed: 10000, is_shared: true, priced_at: PRICED },
      { id: 'h2', value_aed: 5000, invested_value_aed: null, is_shared: true, priced_at: PRICED },
    ];
    const result = portfolioInvestedAndGain(holdings, null);
    expect(result.invested).toBe(10000);
    expect(result.absolute).toBe(2000);
  });

  it('is unavailable when no holding has an invested figure', () => {
    const result = portfolioInvestedAndGain([{ id: 'h1', value_aed: 100, invested_value_aed: null, is_shared: true, priced_at: PRICED }], null);
    expect(result.available).toBe(false);
  });
});

// QA #5: this figure was called `portfolioGain` and rendered as a gain with a
// ▲ and a percentage. It is a difference of two market values, which is not
// the same thing, and the gap is not academic -- a deposit shows up as
// profit. The name, the flag and the label on the screen now say so; the
// arithmetic cannot be fixed without dated cash flows.
describe('QA #5: portfolio value change is not investment return', () => {
  const RANGE = '1M';
  const now = new Date('2026-09-20T00:00:00Z');
  const startAsOf = '2026-08-01'; // comfortably before the 1M window opens

  function holding(value) {
    return { id: 'h1', value_aed: value, is_shared: true };
  }

  it('reports a deposit at an unchanged price as a change in value, flagged as such', () => {
    // Worth 10,000 at the range start; 5,000 added since, price flat.
    const history = [{ holding_id: 'h1', as_of: startAsOf, value_aed: 10_000 }];
    const result = portfolioValueChange([holding(15_000)], history, RANGE, null, now);
    expect(result.absolute).toBe(5_000);
    expect(result.pct).toBe(0.5);
    // The investments earned nothing. The only honest thing the function can
    // do about that is refuse to call the number a gain.
    expect(result.includesContributions).toBe(true);
  });

  // The audit (November 2026): "Not enough history yet for 3M" under a chart
  // drawn over 3M. The change waits for every holding's start value, so the
  // screen names the ones that have none.
  it('names the holdings with no value at the range start when it cannot give a change', () => {
    const history = [{ holding_id: 'h1', as_of: startAsOf, value_aed: 10_000 }];
    const result = portfolioValueChange([holding(11_000), { id: 'h2', name: 'Gold', value_aed: 500, is_shared: true }], history, RANGE, null, now);
    expect(result.available).toBe(false);
    expect(result.missing).toEqual(['Gold']);
  });

  it('reports a withdrawal as a fall in value, not a loss, and flags it the same way', () => {
    const history = [{ holding_id: 'h1', as_of: startAsOf, value_aed: 10_000 }];
    const result = portfolioValueChange([holding(6_000)], history, RANGE, null, now);
    expect(result.absolute).toBe(-4_000);
    expect(result.includesContributions).toBe(true);
  });

  it('still reports a genuine price move correctly', () => {
    const history = [{ holding_id: 'h1', as_of: startAsOf, value_aed: 10_000 }];
    const result = portfolioValueChange([holding(11_000)], history, RANGE, null, now);
    expect(result.absolute).toBe(1_000);
    expect(result.pct).toBeCloseTo(0.1, 10);
  });

  it('refuses a partial answer when a holding has no history that far back', () => {
    const history = [{ holding_id: 'h1', as_of: startAsOf, value_aed: 10_000 }];
    const holdings = [holding(11_000), { id: 'h2', value_aed: 5_000, is_shared: true }];
    const result = portfolioValueChange(holdings, history, RANGE, null, now);
    expect(result.available).toBe(false);
    expect(result.absolute).toBeNull();
    // Even the unavailable shape carries the flag, so a caller cannot render
    // one branch with the caveat and the other without it.
    expect(result.includesContributions).toBe(true);
  });

  it('splits a shared holding the same way every other scoped figure does', () => {
    const shared = { id: 'h1', value_aed: 15_000, is_shared: true };
    const history = [{ holding_id: 'h1', as_of: startAsOf, value_aed: 10_000 }];
    const result = portfolioValueChange([shared], history, RANGE, 'm1', now);
    expect(result.nowTotal).toBe(7_500);
    expect(result.startTotal).toBe(5_000);
    expect(result.absolute).toBe(2_500);
  });
});

// QA #6: holdings.value_aed is `not null default 0`, so a holding created
// before its first price refresh stores a zero nobody asserted. Measuring
// that placeholder against a real cost basis reported a total loss on a
// brand-new holding.
describe('QA #6: a never-valued holding has no gain to report', () => {
  const PRICED = '2026-09-19T00:00:00Z';

  it('reports no gain rather than a 100% loss before the first price arrives', () => {
    const pending = { id: 'h1', value_aed: 0, invested_value_aed: 10_000, is_shared: true, priced_at: null };
    expect(holdingGain(pending, null)).toBeNull();
  });

  it('reports the real loss once a price has actually been recorded', () => {
    const priced = { id: 'h1', value_aed: 0, invested_value_aed: 10_000, is_shared: true, priced_at: PRICED };
    // A genuine wipeout is still a wipeout -- the fix suppresses the
    // unasserted zero, not a measured one.
    expect(holdingGain(priced, null)).toEqual({ absolute: -10_000, pct: -1 });
  });

  it('reports an ordinary gain unchanged', () => {
    const priced = { id: 'h1', value_aed: 12_000, invested_value_aed: 10_000, is_shared: true, priced_at: PRICED };
    expect(holdingGain(priced, null)).toEqual({ absolute: 2_000, pct: 0.2 });
  });
});

// QA #6 reached the individual holding row and stopped there. holdingGain
// refuses to compare a placeholder zero against a cost basis; the aggregate
// one level up kept doing exactly that.
describe('a holding awaiting its first valuation is not a loss', () => {
  const priced = {
    id: 'h1', is_shared: true, owner_member_id: null,
    value_aed: 12000, invested_value_aed: 10000, priced_at: '2026-09-01T00:00:00Z',
  };
  // value_aed is 0 because the column is not null, not because it is worthless.
  const pending = {
    id: 'h2', is_shared: true, owner_member_id: null,
    value_aed: 0, invested_value_aed: 10000, priced_at: null,
  };

  it('does not report a 100% loss on a brand-new holding', () => {
    const gain = portfolioInvestedAndGain([pending], null);
    // Old behaviour: invested 10000, value 0, absolute -10000, pct -1.
    expect(gain.available).toBe(false);
    expect(gain.absolute).toBe(0);
    expect(gain.pct).toBeNull();
    expect(gain.pending).toBe(1);
  });

  it('leaves it out of a portfolio that also holds priced positions', () => {
    const gain = portfolioInvestedAndGain([priced, pending], null);
    expect(gain.available).toBe(true);
    expect(gain.invested).toBe(10000);
    expect(gain.absolute).toBe(2000);
    expect(gain.pct).toBeCloseTo(0.2);
    // Reported, not silently dropped: the figure omits a holding.
    expect(gain.pending).toBe(1);
  });

  it('counts nothing pending once every holding is valued', () => {
    expect(portfolioInvestedAndGain([priced], null).pending).toBe(0);
  });

  it('still ignores holdings with no cost basis at all', () => {
    const noBasis = { ...priced, id: 'h3', invested_value_aed: null };
    const gain = portfolioInvestedAndGain([priced, noBasis], null);
    expect(gain.invested).toBe(10000);
    expect(gain.pending).toBe(0);
  });
});

describe('costFromUnits', () => {
  it('is true with units and an average price in a currency the database converts', () => {
    for (const currency of ['AED', 'USD', 'INR', 'inr']) {
      expect(costFromUnits({ quantity: 10, avg_price: 100, currency })).toBe(true);
    }
    expect(costFromUnits({ quantity: '10', avg_price: '100.5', currency: 'USD' })).toBe(true);
  });

  it('is false without both numbers, or in a currency it cannot convert', () => {
    expect(costFromUnits({ quantity: 10, avg_price: null, currency: 'USD' })).toBe(false);
    expect(costFromUnits({ quantity: '', avg_price: 100, currency: 'USD' })).toBe(false);
    expect(costFromUnits({ quantity: '  ', avg_price: '100', currency: 'USD' })).toBe(false);
    expect(costFromUnits({ quantity: 'x', avg_price: '100', currency: 'USD' })).toBe(false);
    expect(costFromUnits({ quantity: 10, avg_price: 100, currency: 'GBP' })).toBe(false);
    expect(costFromUnits({ quantity: 10, avg_price: 100 })).toBe(false);
    expect(costFromUnits()).toBe(false);
  });
});

describe('largestConcentration', () => {
  const PRICED = '2026-09-01T00:00:00Z';
  const holding = (name, value, extra = {}) => ({ id: name, name, value_aed: value, asset_class: 'us_equity', is_shared: true, priced_at: PRICED, ...extra });

  it('names a sector when it holds more than any one holding', () => {
    const c = largestConcentration([holding('A', 300, { sector: 'technology' }), holding('B', 300, { sector: 'technology' }), holding('C', 400, { sector: 'energy' })], null);
    expect(c).toMatchObject({ kind: 'sector', name: 'Technology', value: 600, total: 1000, untagged: 0, cap: null });
    expect(c.share).toBeCloseTo(0.6);
  });

  it('names the holding itself when it is alone in its sector, or has none', () => {
    expect(largestConcentration([holding('A', 500, { sector: 'technology' }), holding('B', 500, { sector: 'energy' })], null)).toMatchObject({ kind: 'holding', name: 'A', sector: 'technology' });
    const untagged = largestConcentration([holding('A', 700), holding('B', 300, { sector: 'energy' })], null);
    expect(untagged).toMatchObject({ kind: 'holding', name: 'A', sector: null, untagged: 1 });
    expect(untagged.share).toBeCloseTo(0.7);
  });

  it('leaves out cash and holdings not valued yet, and counts a broad fund only in the whole', () => {
    const c = largestConcentration(
      [holding('Fund', 600, { sector: 'broad' }), holding('A', 400, { sector: 'technology' }), holding('Cash', 5000, { asset_class: 'cash' }), holding('New', 0, { priced_at: null })],
      null,
    );
    expect(c).toMatchObject({ kind: 'holding', name: 'A', total: 1000 });
    expect(c.share).toBeCloseTo(0.4);
  });

  it('says when everything is in funds spread across sectors, and null with nothing invested', () => {
    expect(largestConcentration([holding('Fund', 600, { sector: 'broad' })], null, 25)).toMatchObject({ kind: 'spread', share: 0, cap: { pct: 25, above: false } });
    expect(largestConcentration([holding('Cash', 5000, { asset_class: 'cash' })], null)).toBeNull();
    expect(largestConcentration([], null)).toBeNull();
  });

  it('measures against the cap, above only past it', () => {
    const hs = [holding('A', 250, { sector: 'technology' }), holding('B', 750, { sector: 'broad' })];
    expect(largestConcentration(hs, null, 25).cap).toEqual({ pct: 25, above: false });
    expect(largestConcentration(hs, null, '20.00').cap).toEqual({ pct: 20, above: true });
  });

  // The "{n} untagged" chip opens the one most worth tagging.
  it('names the largest holding still without a sector', () => {
    const c = largestConcentration([holding('A', 700), holding('B', 300, { sector: 'energy' }), holding('C', 900), holding('Gold', 2000, { asset_class: 'commodity' })], null);
    expect(c).toMatchObject({ untagged: 2, untaggedId: 'C' });
    expect(largestConcentration([holding('B', 300, { sector: 'energy' })], null).untaggedId).toBeNull();
  });

  it('reads a sector only on shares and share funds, and asks only for theirs', () => {
    const c = largestConcentration([holding('Gold', 500, { asset_class: 'commodity', sector: 'materials' }), holding('Coin', 300, { asset_class: 'crypto' }), holding('B', 200)], null);
    expect(c).toMatchObject({ kind: 'holding', name: 'Gold', sector: null, untagged: 1 });
  });

  // An Indian holding keeps its broker's sector, which counts on its own.
  it("names an Indian broker's sector, and counts it apart from the market sector beside it", () => {
    const hs = [
      holding('L&T', 300, { asset_class: 'india_equity', sector: 'engineering_capital_goods' }),
      holding('Cummins', 250, { asset_class: 'india_equity', sector: 'engineering_capital_goods' }),
      holding('Netweb', 200, { asset_class: 'india_equity', sector: 'software_services' }),
      holding('MSFT', 250, { sector: 'technology' }),
    ];
    expect(largestConcentration(hs, null)).toMatchObject({ kind: 'sector', name: 'Engineering & capital goods', value: 550 });
  });

  it('follows the scope: a partner sees their own holdings and half of the shared ones', () => {
    const hs = [holding('Shared', 400, { sector: 'energy' }), holding('Mine', 300, { is_shared: false, owner_member_id: 'm1' }), holding('Theirs', 900, { is_shared: false, owner_member_id: 'm2' })];
    const c = largestConcentration(hs, 'm1');
    expect(c).toMatchObject({ kind: 'holding', name: 'Mine', value: 300, total: 500 });
  });
});

describe('isClosedHolding', () => {
  it('calls a traded holding at zero units closed, and nothing else', () => {
    expect(isClosedHolding({ trades_version: 4, quantity: 0 })).toBe(true);
    expect(isClosedHolding({ trades_version: 4, quantity: '0.00000000' })).toBe(true);
    expect(isClosedHolding({ trades_version: 4, quantity: 3 })).toBe(false);
    // Never traded: a zero (or blank) is a hand-entered figure, not a sale.
    expect(isClosedHolding({ trades_version: 0, quantity: 0 })).toBe(false);
    expect(isClosedHolding({ trades_version: -2, quantity: 0 })).toBe(false);
    expect(isClosedHolding({ trades_version: 4, quantity: null })).toBe(false);
  });
});

describe('paysDividends', () => {
  it('is true for the share classes the dividend feeds cover, and false otherwise', async () => {
    const { paysDividends } = await import('./holdings');
    expect(['us_equity', 'intl_equity', 'india_equity'].every(paysDividends)).toBe(true);
    expect(['commodity', 'india_mf', 'crypto', 'cash', 'uae_equity', 'sukuk'].some(paysDividends)).toBe(false);
  });
});

// The outside review, B-06, and the fresh review of it: a past day sums the
// holdings held then. One bought later was worth nothing to the household
// before it was added, so the line steps up when it was bought, as it did.
// One that was held but has no value recorded for the day is left out of
// that day's sum, and the day names it, so the chart can say so.
describe('historyPoints', () => {
  it('turns one row a holding into one point a day', () => {
    expect(historyPoints([{ holding_id: 'a', days: ['2026-12-01', '2026-12-02'], values: [1, 2.5] }, { holding_id: 'b', days: ['2026-12-02'], values: [3] }])).toEqual([
      { holding_id: 'a', as_of: '2026-12-01', value_aed: 1 },
      { holding_id: 'a', as_of: '2026-12-02', value_aed: 2.5 },
      { holding_id: 'b', as_of: '2026-12-02', value_aed: 3 },
    ]);
  });
});

describe('portfolioSeries', () => {
  // The days come one holding after another now, not in order of the day.
  it('finds the latest value up to each day whatever order the points are in', () => {
    const holdings = [{ id: 'a', name: 'A', value_aed: 9, is_shared: true, created_at: '2026-01-01T00:00:00Z' }, { id: 'b', name: 'B', value_aed: 9, is_shared: true, created_at: '2026-01-01T00:00:00Z' }];
    const points = [['a', '2026-09-03', 30], ['a', '2026-09-01', 10], ['b', '2026-09-02', 200]].map(([holding_id, as_of, value_aed]) => ({ holding_id, as_of, value_aed }));
    const series = portfolioSeries(holdings, points, null, new Date(2026, 8, 4));
    expect(series.slice(0, 3).map((p) => [p.total, p.missing])).toEqual([[10, ['B']], [210, []], [230, []]]);
  });

  const a = { id: 'a', name: 'AAA', is_shared: true, value_aed: 1200, created_at: '2026-08-01T08:00:00Z' };
  const b = { id: 'b', name: 'BBB', is_shared: true, value_aed: 800, created_at: '2026-10-01T08:00:00Z' };
  const history = [
    { holding_id: 'a', as_of: '2026-09-01', value_aed: 1000 },
    { holding_id: 'a', as_of: '2026-10-01', value_aed: 1100 },
    { holding_id: 'b', as_of: '2026-10-01', value_aed: 700 },
  ];
  const now = new Date(2026, 10, 8, 12);

  it('steps up when a holding is bought, and keeps the history before it', () => {
    const series = portfolioSeries([a, b], history, null, now);
    expect(series.map((p) => p.total)).toEqual([1000, 1800, 2000]);
    expect(series.map((p) => p.missing)).toEqual([[], [], []]);
    expect(series[series.length - 1].isLive).toBe(true);
  });

  it('names a holding held on a day with no value recorded for it', () => {
    // Held since August, but its first recorded value is in October.
    const early = { ...b, created_at: '2026-08-01T08:00:00Z' };
    const series = portfolioSeries([a, early], history, null, now);
    expect(series.map((p) => p.total)).toEqual([1000, 1800, 2000]);
    expect(series.map((p) => p.missing)).toEqual([['BBB'], [], []]);
  });

  it('still draws the others when one holding has no value at all', () => {
    const unpriced = { id: 'c', name: 'CCC', is_shared: true, value_aed: 0, created_at: '2026-08-01T08:00:00Z' };
    const series = portfolioSeries([a, unpriced], history, null, now);
    expect(series.map((p) => p.total)).toEqual([1000, 1100, 1200]);
    expect(series[0].missing).toEqual(['CCC']);
  });
});

// The outside review, B-05: a stored history day is a calendar day. Read as a
// UTC instant it began at 04:00 in Dubai, so a range's starting value changed
// at 04:00.
describe('a range read in Dubai time', () => {
  let saved;
  beforeAll(() => {
    saved = process.env.TZ;
    process.env.TZ = 'Asia/Dubai';
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  });

  it('starts from the same value at 02:00 as at 05:00', () => {
    const h = { id: 'a', is_shared: true, value_aed: 1200 };
    const history = [
      { holding_id: 'a', as_of: '2026-10-31', value_aed: 1000 },
      { holding_id: 'a', as_of: '2026-11-01', value_aed: 1100 },
    ];
    const early = portfolioValueChange([h], history, '1W', null, new Date(2026, 10, 8, 2));
    const later = portfolioValueChange([h], history, '1W', null, new Date(2026, 10, 8, 5));
    expect(early.startTotal).toBe(1100);
    expect(later.startTotal).toBe(1100);
  });
});
