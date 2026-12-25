import { describe, it, expect } from 'vitest';
import {
  buildDividendInput, comingUp, dividendDestination, dividendHeadline, dividendSources, dividendsByHolding, dividendsByMarket, dividendsByMonth, feedFreshness,
  feedDifferences, feedStamp, needsYou, spendingEquivalent,
} from './dividendSummary';

const TODAY = '2026-11-03';
const RUPEES = [{ base: 'AED', quote: 'INR', day: '2025-01-01', rate: 25 }];
const US = { id: 'h-us', name: 'ABC', asset_class: 'us_equity', currency: 'USD', price_symbol: 'ABC', price_provider: 'twelvedata', quantity: 10,
  is_shared: false, owner_member_id: 'm2', funds_account_id: 'f-usd', sector: 'technology', dividend_tax_pct: 30, current_price: 50, avg_price: 40 };
const IN = { id: 'h-in', name: 'XYZ', asset_class: 'india_equity', currency: 'INR', price_symbol: 'XYZ.NS', price_provider: 'yahoo', quantity: 100,
  is_shared: true, owner_member_id: null, funds_account_id: 'f-inr', sector: null, dividend_tax_pct: 20.8, current_price: 500, avg_price: 400 };
const ACCOUNTS = [
  { id: 'f-usd', name: 'Dollar broker funds', type: 'broker_funds', currency: 'USD', dividends_into_account_id: null, archived_at: null },
  { id: 'f-inr', name: 'Rupee broker funds', type: 'broker_funds', currency: 'INR', dividends_into_account_id: 'a-inr', archived_at: null },
  { id: 'a-inr', name: 'Rupee bank', type: 'checking', currency: 'INR', archived_at: null },
];
const row = (id, holding, extra) => ({ id, holding_id: holding.id, currency: holding.currency, review_reason: null, ex_date: null, pay_date: null, credited_on: null,
  expected_gross: 0, expected_tax: 0, expected_fees: 0, expected_net: 0, received_net: null, ...extra });
const DIVIDENDS = [
  row('d1', US, { status: 'received', ex_date: '2026-09-01', credited_on: '2026-09-20', expected_net: 20, received_net: 20, paid_into_account_id: 'f-usd' }),
  row('d2', IN, { status: 'presumed', ex_date: '2026-07-01', credited_on: '2026-08-01', expected_net: 500, paid_into_account_id: 'a-inr' }),
  row('d4', US, { status: 'received', ex_date: null, credited_on: '2026-10-10', expected_net: 20, received_net: 20, paid_into_account_id: 'f-usd' }),
  row('d5', US, { status: 'earned', ex_date: '2026-10-25', pay_date: '2026-11-15', expected_gross: 28, expected_tax: 8, expected_net: 20, paid_into_account_id: 'f-usd' }),
];
const TRADES = [
  { holding_id: 'h-us', kind: 'opening', trade_date: '2026-09-01' },
  { holding_id: 'h-in', kind: 'opening', trade_date: '2025-09-01' },
];
const item = (kind, extra) => ({ kind, day: null, month: null, gross: 0, withheld: 0, fees: 0, net: 0, ...extra });
const FORECASTS = {
  'h-us': {
    status: 'ok', frequency: { kind: 'quarterly', perYear: 4, intervalMonths: 3 }, next: { day: '2026-11-15' }, ordinaryPerShareNextYear: 2,
    items: [
      item('earned', { dividendId: 'd5', day: '2026-11-15', gross: 28, withheld: 8, net: 20, currency: 'USD' }),
      item('declared', { eventId: 'e-dec', day: '2026-11-20', gross: 28, withheld: 8, net: 20, currency: 'USD' }),
      item('projected', { month: '2027-01', gross: 56, withheld: 16, net: 40, currency: 'USD' }),
    ],
  },
  'h-in': {
    status: 'ok', frequency: { kind: 'yearly', perYear: 1, intervalMonths: 12 }, next: { month: '2027-02' }, ordinaryPerShareNextYear: 12.5,
    items: [item('projected', { month: '2027-02', gross: 1250, withheld: 250, net: 1000, currency: 'INR' })],
  },
};

function input(over = {}) {
  return {
    holdings: [US, IN], dividends: DIVIDENDS, trades: TRADES, events: [], splits: [], payments: {}, forecasts: FORECASTS, feedStatus: [], accounts: ACCOUNTS,
    specialParts: [], scopeMemberId: null, fx: { fxHistory: RUPEES, inrPerAed: null }, today: TODAY, ...over,
  };
}

describe('the headline', () => {
  it('received counts the last twelve months by credit date, and says the presumed part', () => {
    const h = dividendHeadline(input());
    // 20 + 20 dollars at the peg, and 500 rupees at 25 a dirham.
    expect(h.received.aed).toBeCloseTo(166.9, 2);
    expect(h.received.presumedAed).toBeCloseTo(20, 2);
    expect(h.received.notCounted).toBe(0);
    // 80 dollars and 1,000 rupees ahead.
    expect(h.expected.aed).toBeCloseTo(333.8, 2);
    expect(h.expected.monthlyAed).toBeCloseTo(27.82, 2);
  });

  // The revamp, phase 5c (design note: "+{n}% on the last 12"): the next
  // twelve months against the last, once the record covers all twelve.
  // The fresh review of 5c: every market's record must cover the twelve
  // months, or the change is one market's record starting.
  it('sets the year ahead against the last twelve months, once every market covers them', () => {
    const covered = [{ holding_id: 'h-us', kind: 'opening', trade_date: '2025-06-01' }, { holding_id: 'h-in', kind: 'opening', trade_date: '2025-06-01' }];
    expect(dividendHeadline(input({ trades: covered })).expected.changeOnLast12).toBeCloseTo(1, 3);
    // US opened in September: India covers the twelve months, the US doesn't.
    expect(dividendHeadline(input()).expected.changeOnLast12).toBeNull();
    // US-only, the record starts in September: the last twelve months aren't all there.
    expect(dividendHeadline(input({ holdings: [US] })).expected.changeOnLast12).toBeNull();
    // Nothing received, nothing to set it against.
    expect(dividendHeadline(input({ trades: covered, dividends: [] })).expected.changeOnLast12).toBeNull();
    // A figure left out for want of a rate would make the change a part's.
    expect(dividendHeadline(input({ trades: covered, fx: { fxHistory: [], inrPerAed: null } })).expected.changeOnLast12).toBeNull();
  });

  it('a rupee dividend with no rate is not counted, and the total says how many', () => {
    const h = dividendHeadline(input({ fx: { fxHistory: [], inrPerAed: null } }));
    expect(h.received.aed).toBeCloseTo(146.9, 2);
    expect(h.received.notCounted).toBe(1);
    expect(h.expected.notCounted).toBe(1);
  });

  // A dividend stores its own currency; the holding's is what it says now
  // (SHR-420). 20 + 20 dollars stay dollars even if the holding read rupees.
  it("counts each dividend in its own currency, not the holding's", () => {
    const relabelled = { ...US, currency: 'INR' };
    const h = dividendHeadline(input({ holdings: [relabelled, IN] }));
    expect(h.received.aed).toBeCloseTo(166.9, 2);
    expect(comingUp(input({ holdings: [relabelled, IN] })).find((c) => c.dividendId === 'd5').currency).toBe('USD');
  });

  it("a shared holding counts half in one member's scope", () => {
    const h = dividendHeadline(input({ scopeMemberId: 'm1' }));
    expect(h.received.aed).toBeCloseTo(10, 2);
    expect(h.received.presumedAed).toBeCloseTo(10, 2);
    expect(h.expected.aed).toBeCloseTo(20, 2);
  });

  it("one market's history covers less than the other's, and the headline says so", () => {
    const h = dividendHeadline(input());
    expect(h.received.since).toBeNull();
    expect(h.markets).toEqual([
      expect.objectContaining({ market: 'IN', since: null, start: '2025-09-01' }),
      expect.objectContaining({ market: 'US', since: '2026-09-01', start: '2026-09-01' }),
    ]);
    expect(h.markets[1].receivedAed).toBeCloseTo(146.9, 2);
    expect(h.coverageDiffers).toBe(true);
    expect(dividendHeadline(input({ holdings: [US] })).coverageDiffers).toBe(false);
  });
});

describe('by month', () => {
  it('by month: presumed apart, expected in the next twelve, earned view leaves out receipts with no ex-date and counts them', () => {
    const received = dividendsByMonth(input(), 'received');
    const month = (m) => received.months.find((x) => x.month === m);
    expect(received.months.at(-1).month).toBe('2027-11');
    expect(month('2026-09').actualAed).toBeCloseTo(73.45, 2);
    expect(month('2026-08')).toMatchObject({ actualAed: 0, presumedAed: 20 });
    expect(month('2026-11').expectedAed).toBeCloseTo(146.9, 2);
    expect(month('2027-01').expectedAed).toBeCloseTo(146.9, 2);
    expect(received.years.find((y) => y.year === 2026).aed).toBeCloseTo(166.9, 2);
    expect(received.leftOut).toBe(0);

    const earned = dividendsByMonth(input(), 'earned');
    expect(earned.months.find((x) => x.month === '2026-07').actualAed).toBeCloseTo(20, 2);
    expect(earned.months.find((x) => x.month === '2026-10').actualAed).toBeCloseTo(73.45, 2);
    expect(earned.leftOut).toBe(1);
  });

  // The revamp, phase 5c (decision 2): the last 12 months and the next 12,
  // matching the strip's "12 months"; older months stay in Activity.
  it("starts where the earliest record does, at most 12 months back, so months nobody tracked aren't shown as nothing received", () => {
    // India's opening entry is September 2025, before the twelve months shown.
    const received = dividendsByMonth(input(), 'received');
    expect(received.months[0].month).toBe('2025-12');
    expect(received.months).toHaveLength(24);
    expect(received.years.map((y) => y.year)).toEqual([2025, 2026]);

    // A record that starts within the twelve months starts the chart there.
    const recent = (day) => [{ holding_id: 'h-us', kind: 'opening', trade_date: day }, { holding_id: 'h-in', kind: 'opening', trade_date: day }];
    expect(dividendsByMonth(input({ trades: recent('2026-03-01'), dividends: [] }), 'received').months[0].month).toBe('2026-03');

    // An imported receipt's ex-date before its credit date keeps its month in the Earned view.
    const imported = row('d9', IN, { status: 'received', ex_date: '2026-02-20', credited_on: '2026-03-10', expected_net: 500, received_net: 500 });
    const earned = dividendsByMonth(input({ trades: recent('2026-03-01'), dividends: [...DIVIDENDS, imported] }), 'earned');
    expect(earned.months[0].month).toBe('2026-02');
    expect(earned.months[0].actualAed).toBeCloseTo(20, 2);

    // With nothing recorded at all, only this month and the year ahead.
    expect(dividendsByMonth(input({ trades: [], dividends: [] }), 'received').months[0].month).toBe('2026-11');
  });

  // The readout: this year so far, and what is expected of whichever year
  // holds more of the twelve months ahead, named by the months it holds
  // (the fresh review of 5c: in January, the rest of this year, not one month
  // of the next).
  it('gives this year so far, and what is expected of the year holding more of the twelve months ahead', () => {
    const { thisYear, ahead } = dividendsByMonth(input(), 'received');
    expect(thisYear).toEqual({ year: 2026, aed: expect.closeTo(166.9, 2) });
    expect(ahead).toEqual({ year: 2027, part: 'next', from: '2027-01', to: '2027-11', aed: expect.closeTo(186.9, 2) });
    const january = dividendsByMonth(input({ today: '2027-01-15' }), 'received').ahead;
    expect(january).toMatchObject({ year: 2027, part: 'rest', from: '2027-02', to: '2027-12' });
    expect(january.aed).toBeCloseTo(40, 2);
    expect(dividendsByMonth(input({ today: '2026-12-10' }), 'received').ahead).toMatchObject({ year: 2027, part: 'next', from: '2027-01', to: '2027-12' });
  });
});

describe('by holding: what is and is not projected or recorded', () => {
  const payments = { ABC: [{ exDate: '2026-09-01', ordinary: 2, ordinaryToday: 2 }], 'XYZ.NS': [{ exDate: '2026-07-01', ordinary: 5, ordinaryToday: 5 }] };

  it("a holding with no opening entry says its dividends aren't recorded", () => {
    const b = dividendsByHolding(input({ trades: [TRADES[0]], payments }));
    expect(b.rows.find((r) => r.holding.id === 'h-in').noOpening).toBe(true);
    expect(b.rows.find((r) => r.holding.id === 'h-us').noOpening).toBe(false);
  });

  it("a holding that isn't projected has no yield, and the headline counts it", () => {
    const forecasts = { ...FORECASTS, 'h-in': { status: 'not_enough_history', frequency: { kind: 'too_new' }, next: null, ordinaryPerShareNextYear: 0, items: [] } };
    const b = dividendsByHolding(input({ forecasts, payments }));
    expect(b.rows.find((r) => r.holding.id === 'h-in')).toMatchObject({ projected: false, yields: { onValue: null, onCost: null } });
    expect(b.rows.find((r) => r.holding.id === 'h-us')).toMatchObject({ projected: true, yields: { onValue: 0.04, onCost: 0.05 } });
    expect(dividendHeadline(input({ forecasts })).expected.notProjected).toBe(1);
    expect(dividendHeadline(input()).expected.notProjected).toBe(0);
    // Sold: what was earned still counts, but there is no yield on units not held.
    const sold = { ...FORECASTS, 'h-us': { ...FORECASTS['h-us'], status: 'not_held', items: [FORECASTS['h-us'].items[0]] } };
    expect(dividendsByHolding(input({ forecasts: sold, payments })).rows.find((r) => r.holding.id === 'h-us').yields).toEqual({ onValue: null, onCost: null });
  });
});

describe('by holding', () => {
  const NONE = { ...US, id: 'h-none', name: 'QUIET', price_symbol: 'QUIET' };
  const FAILING = { ...US, id: 'h-fail', name: 'BROKEN', price_symbol: 'BROKEN' };
  const NEW = { ...US, id: 'h-new', name: 'FRESH', price_symbol: 'FRESH' };
  const status = (symbol, extra) => ({ symbol, provider: 'alphavantage', kind: 'dividends', last_success_at: '2026-11-02T01:30:00Z', fail_count: 0, covered_from: '2015-01-01', ...extra });

  it('by holding: sorted by expected; none found since the latest coverage date; failing and not-checked-yet kept apart', () => {
    const b = dividendsByHolding(input({
      holdings: [IN, US, NONE, FAILING, NEW],
      payments: { ABC: [{ exDate: '2026-09-01', ordinary: 2, ordinaryToday: 2 }], 'XYZ.NS': [{ exDate: '2026-07-01', ordinary: 5, ordinaryToday: 5 }] },
      feedStatus: [status('ABC'), { ...status('XYZ.NS'), provider: 'yahoo' }, status('QUIET', { covered_from: '2016-03-01' }), status('BROKEN', { fail_count: 2, last_success_at: null })],
    }));
    expect(b.rows.map((r) => r.holding.id)).toEqual(['h-us', 'h-in']);
    expect(b.rows[0]).toMatchObject({ lastOrdinaryPerShare: 2, next: { day: '2026-11-15' }, status: 'ok', yields: { onValue: 0.04, onCost: 0.05 } });
    expect(b.rows[0].frequency.kind).toBe('quarterly');
    expect(b.rows[0].receivedAed).toBeCloseTo(146.9, 2);
    expect(b.none).toEqual({ since: '2016-03-01', holdings: [NONE] });
    expect(b.failing).toEqual([FAILING]);
    expect(b.notChecked).toEqual([NEW]);
  });
});

describe('where it comes from', () => {
  it('sources by market and by sector, unknown sector last', () => {
    const s = dividendSources(input());
    expect(s.markets).toEqual([
      expect.objectContaining({ market: 'US', withholdingPct: 28.6 }),
      expect.objectContaining({ market: 'IN', withholdingPct: 20 }),
    ]);
    expect(s.markets[0].expectedAed).toBeCloseTo(293.8, 2);
    expect(s.sectors.map((x) => x.sector)).toEqual(['technology', 'unknown']);
  });
});

// The outside review, B-10: in one member's scope, the withholding rate is
// weighted by what is theirs, a shared holding at half.
describe('where it comes from, in one member\'s scope', () => {
  it('weights the withholding rate by the member\'s own figures', () => {
    const mine = { ...US, id: 'h-mine', owner_member_id: 'm1', is_shared: false };
    const shared = { ...US, id: 'h-shared', owner_member_id: null, is_shared: true };
    const forecasts = {
      'h-mine': { status: 'ok', items: [item('projected', { month: '2027-01', gross: 100, withheld: 30, net: 70, currency: 'USD' })] },
      'h-shared': { status: 'ok', items: [item('projected', { month: '2027-01', gross: 1000, withheld: 100, net: 900, currency: 'USD' })] },
    };
    const s = dividendSources(input({ holdings: [mine, shared], forecasts, scopeMemberId: 'm1' }));
    // 30 + 50 withheld of 100 + 500: 13.3%, not the household's 130 of 1,100.
    expect(s.markets).toEqual([expect.objectContaining({ market: 'US', withholdingPct: 13.3 })]);
  });
});

describe('spending equivalent', () => {
  // A closed month of shared spending of 1,000, for each of the last n months.
  const spending = (n) => Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 9 - i, 10));
    return { amount: -1000, kind: 'expense', occurred_at: d.toISOString().slice(0, 10), is_shared: true, category_id: 'c' };
  });
  const now = new Date(2026, 10, 3);

  it('spending equivalent: received once twelve months are covered, expected before; none under three months', () => {
    const covered = input({ holdings: [IN], trades: [{ holding_id: 'h-in', kind: 'opening', trade_date: '2024-01-01' }] });
    // 500 rupees received (20 dirhams) against 12,000 spent.
    expect(spendingEquivalent(covered, { transactions: spending(12), now })).toEqual({ pct: 0.2, basis: 'received' });
    // Covered for two months only: 333.8 expected against 12,000 a year.
    expect(spendingEquivalent(input(), { transactions: spending(12), now })).toEqual({ pct: 2.8, basis: 'expected' });
    expect(spendingEquivalent(input(), { transactions: spending(2), now })).toBeNull();
    expect(spendingEquivalent(input(), { transactions: [], now })).toBeNull();
  });
});

describe('coming up', () => {
  it("coming up: earned and declared, soonest first; only an earned one into a broker's fund can be recorded; a declared one goes where the fund's dividends land", () => {
    const bankRow = row('d6', IN, { status: 'earned', ex_date: '2026-10-20', pay_date: '2026-11-10', expected_net: 250, paid_into_account_id: 'a-inr' });
    const forecasts = { ...FORECASTS, 'h-in': { ...FORECASTS['h-in'], items: [item('declared', { eventId: 'e-in', day: '2026-12-05', net: 1000, currency: 'INR' })] } };
    const c = comingUp(input({ dividends: [...DIVIDENDS, bankRow], forecasts }));
    expect(c.map((x) => [x.kind, x.dividendId ?? x.eventId, x.day, x.canRecord])).toEqual([
      ['earned', 'd6', '2026-11-10', false],
      ['earned', 'd5', '2026-11-15', true],
      ['declared', 'e-dec', '2026-11-20', false],
      ['declared', 'e-in', '2026-12-05', false],
    ]);
    expect(c[2].destinationAccountId).toBe('f-usd');
    expect(c[3].destinationAccountId).toBe('a-inr');
    expect(dividendDestination(IN, ACCOUNTS.map((a) => (a.id === 'a-inr' ? { ...a, archived_at: '2026-01-01' } : a)))).toBe('f-inr');
  });
});

describe('coming up, in scope', () => {
  it("in one member's scope, a shared holding's dividends are half, in their own currency as in dirhams", () => {
    const shared = { ...US, is_shared: true, owner_member_id: null };
    const c = comingUp(input({ holdings: [shared, IN], scopeMemberId: 'm1' }));
    const earned = c.find((x) => x.dividendId === 'd5');
    expect(earned.net).toBe(10);
    expect(earned.netAed).toBeCloseTo(36.7, 1);
    expect(c.find((x) => x.eventId === 'e-dec').net).toBe(10);
  });
});

describe('needs you', () => {
  it('names each thing that needs a member, in words', () => {
    const flagged = needsYou(input({ dividends: [row('d7', US, { status: 'received', review_reason: 'possible_duplicate' })] }));
    expect(flagged).toEqual([expect.objectContaining({ kind: 'flagged', dividendId: 'd7', text: 'The feed has a dividend close to this date. Is it this one?' })]);

    const oneOff = needsYou(input({ dividends: [], payments: { ABC: [{ eventId: 'e-big', exDate: '2026-03-14', amount: 4, oneOff: 'candidate', special: 3 }] } }));
    expect(oneOff).toEqual([expect.objectContaining({
      kind: 'one_off', eventId: 'e-big', special: 3, text: 'ABC paid USD 4.00 a share on 14 Mar, more than twice its usual. Was part of it a one-off?',
    })]);

    const trades = [{ holding_id: 'h-us', kind: 'opening', trade_date: '2025-01-01' }];
    const splits = [{ symbol: 'ABC', effective_date: '2026-06-02', ratio: 10 }];
    expect(needsYou(input({ dividends: [], trades, splits }))).toEqual([
      expect.objectContaining({ kind: 'split_not_traded', text: "ABC split 10 for 1 on 2 Jun, but its trades don't show it." }),
    ]);
    expect(needsYou(input({ dividends: [], splits, trades: [...trades, { holding_id: 'h-us', kind: 'split', trade_date: '2026-06-02', units: 10 }] }))).toEqual([]);
    // Recorded when the new shares arrived, a few days on: the same split.
    expect(needsYou(input({ dividends: [], splits, trades: [...trades, { holding_id: 'h-us', kind: 'split', trade_date: '2026-06-05', units: 10 }] }))).toEqual([]);
    // A different ratio is a different split.
    expect(needsYou(input({ dividends: [], splits, trades: [...trades, { holding_id: 'h-us', kind: 'split', trade_date: '2026-06-02', units: 2 }] }))).toHaveLength(1);

    const events = [{ id: 'e-early', symbol: 'ABC', ex_date: '2026-03-14', pay_date: '2026-03-10', amount: 1, superseded_by: null, missed_checks: 0 }];
    expect(needsYou(input({ dividends: [], trades, events }))).toEqual([
      expect.objectContaining({ kind: 'add_by_hand', eventId: 'e-early', text: "ABC's dividend of 14 Mar needs adding by hand: its pay date is before its ex-date." }),
    ]);
  });
});

describe('freshness', () => {
  it('per market: the last success, failing checks of either kind with their last success and last failure, and whether the feed has run', () => {
    const OTHER = { ...US, id: 'h-other', price_symbol: 'BROKEN' };
    const feedStatus = [
      { symbol: 'ABC', provider: 'alphavantage', kind: 'dividends', last_success_at: '2026-11-02T01:30:00Z', fail_count: 0, covered_from: '2012-01-01' },
      // A failed split check shows behind a good dividend check.
      { symbol: 'ABC', provider: 'alphavantage', kind: 'splits', last_success_at: null, last_failure_at: '2026-11-02T01:30:00Z', fail_count: 1, covered_from: null },
      { symbol: 'BROKEN', provider: 'alphavantage', kind: 'dividends', last_success_at: '2026-10-30T01:30:00Z', last_failure_at: '2026-11-02T01:30:00Z', fail_count: 3, covered_from: '2014-01-01' },
      { symbol: 'XYZ.NS', provider: 'yahoo', kind: 'dividends', last_success_at: '2026-11-03T01:30:00Z', fail_count: 0, covered_from: '2005-04-01' },
    ];
    expect(feedFreshness(input({ holdings: [US, OTHER, IN], feedStatus }))).toEqual([
      { market: 'IN', lastSuccessAt: '2026-11-03T01:30:00Z', coveredFrom: '2005-04-01', failing: [], neverRun: false },
      { market: 'US', lastSuccessAt: '2026-11-02T01:30:00Z', coveredFrom: '2014-01-01', neverRun: false, failing: [
        { symbol: 'ABC', kind: 'splits', lastSuccessAt: null, lastFailureAt: '2026-11-02T01:30:00Z' },
        { symbol: 'BROKEN', kind: 'dividends', lastSuccessAt: '2026-10-30T01:30:00Z', lastFailureAt: '2026-11-02T01:30:00Z' },
      ] },
    ]);
    expect(feedFreshness(input()).map((m) => m.neverRun)).toEqual([true, true]);
  });
});

// The Feed chip in the header (the revamp, phase 5c): when the feed last
// checked, amber naming a symbol while one fails.
describe('the feed stamp', () => {
  it('gives the latest check across the markets, and the symbols failing', () => {
    const feedStatus = [
      { symbol: 'ABC', provider: 'alphavantage', kind: 'dividends', last_success_at: '2026-11-02T01:30:00Z', fail_count: 0, covered_from: '2012-01-01' },
      { symbol: 'XYZ.NS', provider: 'yahoo', kind: 'dividends', last_success_at: '2026-11-03T01:30:00Z', last_failure_at: null, fail_count: 2, covered_from: '2005-04-01' },
    ];
    expect(feedStamp(input({ feedStatus }))).toEqual({
      checkedAt: '2026-11-03T01:30:00Z', neverRun: false,
      // With how far back each market's history goes (the fresh review of 5c).
      markets: [{ market: 'IN', checkedAt: '2026-11-03T01:30:00Z', coveredFrom: '2005-04-01' }, { market: 'US', checkedAt: '2026-11-02T01:30:00Z', coveredFrom: '2012-01-01' }],
      failing: [{ market: 'IN', symbol: 'XYZ.NS', kind: 'dividends', lastSuccessAt: '2026-11-03T01:30:00Z', lastFailureAt: null }],
      nse: { checkedAt: null, failing: null },
    });
    expect(feedStamp(input())).toMatchObject({ checkedAt: null, neverRun: true, failing: [] });
  });

  // SHR-478: no figure depends on NSE, so its checks never turn the chip.
  it("gives NSE's checks of the Indian shares apart, never among the symbols failing", () => {
    const OTHER = { ...IN, id: 'h-in2', price_symbol: 'LATE.NS' };
    const nse = (symbol, last_success_at, fail_count = 0) => ({ symbol, provider: 'nse', kind: 'dividends', last_success_at, last_failure_at: null, fail_count, covered_from: null });
    const stamp = (...feedStatus) => feedStamp(input({ holdings: [US, IN, OTHER], feedStatus }));
    expect(stamp(nse('LATE.NS', '2026-11-02T21:30:00Z'), nse('XYZ.NS', '2026-11-02T21:31:00Z'))).toMatchObject({
      checkedAt: null, failing: [], nse: { checkedAt: '2026-11-02T21:31:00Z', failing: null },
    });
    expect(stamp(nse('LATE.NS', '2026-10-30T21:30:00Z', 3), nse('XYZ.NS', null, 1))).toMatchObject({
      failing: [], nse: { checkedAt: '2026-10-30T21:30:00Z', failing: { symbol: 'LATE.NS', more: 1, lastSuccessAt: '2026-10-30T21:30:00Z' } },
    });
    expect(feedStamp(input({ holdings: [US] })).nse).toBeNull();
    expect(feedStamp(input({ holdings: [{ ...IN, price_symbol: 'ELSE.BO' }] })).nse).toBeNull();
  });
});

// By holding grouped by market (the revamp, phase 5c; design/prototype
// byHoldingCard): each market's withholding, received and expected, and
// whether any of its holdings has an opening entry.
describe('by market', () => {
  it('groups the holdings with dividends by market, largest expected first, each with its figures', () => {
    const payments = { ABC: [{ exDate: '2026-09-01', ordinary: 2, ordinaryToday: 2 }], 'XYZ.NS': [{ exDate: '2026-07-01', ordinary: 5, ordinaryToday: 5 }] };
    const { groups } = dividendsByMarket(input({ payments }));
    expect(groups.map((g) => [g.market, g.withholdingPct, g.rows.map((r) => r.holding.id), g.noOpening])).toEqual([
      ['US', 28.6, ['h-us'], false],
      ['IN', 20, ['h-in'], false],
    ]);
    expect(groups[0].receivedAed).toBeCloseTo(146.9, 2);
    expect(groups[0].expectedAed).toBeCloseTo(293.8, 2);
  });

  it('says when no holding in a market has an opening entry and nothing was received there', () => {
    const payments = { 'XYZ.NS': [{ exDate: '2026-07-01', ordinary: 5, ordinaryToday: 5 }] };
    const usOnly = DIVIDENDS.filter((d) => d.holding_id === 'h-us');
    expect(dividendsByMarket(input({ trades: [TRADES[0]], dividends: usOnly, payments })).groups.find((g) => g.market === 'IN').noOpening).toBe(true);
    // Receipts imported before any opening entry: the market has a record,
    // as the strip counts it (the fresh review of 5c).
    expect(dividendsByMarket(input({ trades: [TRADES[0]], payments })).groups.find((g) => g.market === 'IN').noOpening).toBe(false);
  });
});

describe('building the input', () => {
  it("reads the screen's data once: paying holdings in scope, each share's payments, each holding's forecast", () => {
    const events = Array.from({ length: 24 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 9 - i, 15)).toISOString().slice(0, 10);
      return { id: `e-${i}`, symbol: 'ABC', ex_date: d, pay_date: null, amount: 1, superseded_by: null, missed_checks: 0 };
    });
    const data = {
      holdings: [US, { id: 'h-cash', name: 'Cash fund', asset_class: 'cash', is_shared: true }], holdingDividends: DIVIDENDS, holdingTrades: TRADES,
      dividendEvents: events, dividendSplits: [], dividendSpecialParts: [], accounts: ACCOUNTS, fxRateHistory: RUPEES,
      dividendFeedStatus: [{ symbol: 'ABC', provider: 'alphavantage', kind: 'dividends', last_success_at: '2026-11-02T01:30:00Z', fail_count: 0, covered_from: '2010-01-01' }],
    };
    const built = buildDividendInput({ data, household: { inr_per_aed: 24 }, scopeMemberId: null, today: TODAY });
    expect(built.holdings.map((h) => h.id)).toEqual(['h-us']);
    expect(built.payments.ABC).toHaveLength(24);
    expect(built.forecasts['h-us'].frequency.kind).toBe('monthly');
    expect(built.forecasts['h-us'].status).toBe('ok');
    expect(built.fx).toEqual({ fxHistory: RUPEES, inrPerAed: 24 });
  });

  it("a split trade the feed hasn't listed yet doesn't multiply the projection, and isn't applied twice once it has", () => {
    // ABC paid 1 a share each quarter on the old basis; a member recorded a
    // 10-for-1 split two weeks ago, so 100 units are now 1,000.
    const events = ['2025-01-15', '2025-04-15', '2025-07-15', '2025-10-15', '2026-01-15', '2026-04-15', '2026-07-15', '2026-10-15']
      .map((d, i) => ({ id: `e-${i}`, symbol: 'ABC', ex_date: d, pay_date: `${d.slice(0, 8)}25`, amount: 1, superseded_by: null, missed_checks: 0 }));
    const trades = [
      { holding_id: 'h-us', kind: 'opening', trade_date: '2024-06-01', units: 100 },
      { holding_id: 'h-us', kind: 'split', trade_date: '2026-10-20', units: 10 },
    ];
    const build = (dividendSplits) => buildDividendInput({
      data: {
        holdings: [{ ...US, quantity: 1000 }], holdingDividends: [], holdingTrades: trades, dividendEvents: events, dividendSplits, dividendSpecialParts: [],
        accounts: ACCOUNTS, fxRateHistory: RUPEES,
        dividendFeedStatus: [{ symbol: 'ABC', provider: 'alphavantage', kind: 'dividends', last_success_at: '2026-11-02T01:30:00Z', fail_count: 0, covered_from: '2010-01-01' }],
      },
      household: { inr_per_aed: 24 }, scopeMemberId: null, today: TODAY,
    });
    const gross = (built) => built.forecasts['h-us'].items.filter((i) => i.kind === 'projected').map((i) => i.gross);
    expect(gross(build([]))).toEqual([100, 100, 100, 100]);
    // The feed lists it two days before the trade: the same split, once.
    expect(gross(build([{ symbol: 'ABC', effective_date: '2026-10-18', ratio: 10 }]))).toEqual([100, 100, 100, 100]);
    // Needs you still compares the trades against the feed's own splits.
    expect(build([]).splits).toEqual([]);
  });

  // SHR-478: NSE beside Yahoo for Indian shares.
  const indian = ({ dividendEvents = [], dividendSplits = [], trades = [], holdings = [IN] }) => buildDividendInput({
    data: {
      holdings, holdingDividends: [], holdingTrades: [{ holding_id: 'h-in', kind: 'opening', trade_date: '2025-01-01', units: 100 }, ...trades], dividendEvents, dividendSplits,
      dividendSpecialParts: [], accounts: ACCOUNTS, fxRateHistory: RUPEES, dividendFeedStatus: [],
    },
    household: { inr_per_aed: 24 }, scopeMemberId: null, today: TODAY,
  });
  const listing = (ex_date, amount, extra = {}) => ({
    id: `e-${ex_date}`, symbol: 'XYZ.NS', ex_date, pay_date: null, amount, currency: 'INR', source: 'yahoo', nse_amount: null, superseded_by: null, missed_checks: 0, ...extra,
  });
  const onlyNse = (ex_date, amount, extra = {}) => listing(ex_date, amount, { source: 'nse', nse_amount: amount, ...extra });

  it('shows a dividend NSE has announced as declared, and counts none that only NSE lists once its ex-date has come', () => {
    const built = indian({
      dividendEvents: [onlyNse('2026-10-31', 4), onlyNse('2026-11-03', 5), onlyNse('2026-11-09', 3)],
      dividendSplits: [{ symbol: 'XYZ.NS', effective_date: '2026-10-31', ratio: 2 }],
      trades: [{ holding_id: 'h-in', kind: 'split', trade_date: '2026-10-31', units: 2 }],
    });
    expect(comingUp(built).map((x) => [x.kind, x.eventId])).toEqual([['declared', 'e-2026-11-09']]);
    expect(built.payments['XYZ.NS']).toEqual([]);
    expect(needsYou(built)).toEqual([]);
  });

  it("doesn't ask about a split and a bonus recorded as two trades, nor apply them twice", () => {
    const split = (units) => ({ holding_id: 'h-in', kind: 'split', trade_date: '2026-06-16', units });
    const facts = { dividendEvents: [listing('2026-05-30', 44)], dividendSplits: [{ symbol: 'XYZ.NS', effective_date: '2026-06-16', ratio: 10 }] };
    const built = indian({ ...facts, trades: [split(2), split(5)] });
    expect(needsYou(built)).toEqual([]);
    expect(built.payments['XYZ.NS'][0].todayAmount).toBe(4.4);
    // Nor with another split, recorded too, three weeks later.
    const later = { ...facts, dividendSplits: [...facts.dividendSplits, { symbol: 'XYZ.NS', effective_date: '2026-07-06', ratio: 3 }] };
    expect(needsYou(indian({ ...later, trades: [split(2), split(5), { ...split(3), trade_date: '2026-07-06' }] }))).toEqual([]);
    // Only the split recorded: the whole ratio is asked about.
    expect(needsYou(indian({ ...facts, trades: [split(2)] })).map((x) => x.text)).toEqual(["XYZ split 10 for 1 on 16 Jun, but its trades don't show it."]);
  });

  // SHR-483: a dividend Yahoo missed is money left out, so it is asked about.
  it('asks about a dividend only NSE lists, a week after its ex-date, on a holding that held units then', () => {
    const ask = (over = {}, holdingDividends = []) => {
      const built = indian({ dividendEvents: [onlyNse('2026-08-13', 10)], ...over });
      return needsYou({ ...built, dividends: holdingDividends });
    };
    expect(ask()).toEqual([{ kind: 'missed', holdingId: 'h-in', eventId: 'e-2026-08-13', text: "XYZ: NSE lists INR 10.00 a share on 13 Aug, but Yahoo doesn't. Did you get it?" }]);
    // Six days on, Yahoo may list it yet; over two years ago, or dropped by NSE, it isn't asked.
    expect(ask({ dividendEvents: [onlyNse('2026-10-28', 10)] })).toEqual([]);
    expect(ask({ dividendEvents: [onlyNse('2026-08-13', 10, { missed_checks: 2 })] })).toEqual([]);
    // Yahoo has the same amount within a week.
    expect(ask({ dividendEvents: [onlyNse('2026-08-13', 10), listing('2026-08-14', 10)] })).toEqual([]);
    // Before the opening entry, or all sold before the ex-date.
    expect(ask({ dividendEvents: [onlyNse('2024-12-20', 10)] })).toEqual([]);
    expect(ask({ trades: [{ holding_id: 'h-in', kind: 'sell', trade_date: '2026-08-12', units: 100, units_after: 0 }] })).toEqual([]);
    expect(ask({ trades: [{ holding_id: 'h-in', kind: 'sell', trade_date: '2026-08-13', units: 100, units_after: 0 }] })).toHaveLength(1);
    // Recorded already: on that date, skipped as not ours, a day out, or by its credit date alone.
    const had = (extra) => ask({}, [row('d9', IN, { status: 'received', per_share: 10, ...extra })]);
    expect(had({ ex_date: '2026-08-13', per_share: 9 })).toEqual([]);
    expect(had({ event_id: 'e-2026-08-13', status: 'skipped' })).toEqual([]);
    expect(had({ ex_date: '2026-08-14' })).toEqual([]);
    expect(had({ credited_on: '2026-09-05' })).toEqual([]);
    // Another dividend near it says nothing of this one.
    expect(had({ ex_date: '2026-08-14', per_share: 4 })).toHaveLength(1);
    expect(had({ credited_on: '2026-12-20' })).toHaveLength(1);
  });

  // SHR-484: what NSE lists as ordinary is asked about still, and says so.
  it("says when NSE lists an unusually large payment as ordinary", () => {
    const usual = ['2025-02-01', '2025-08-01', '2026-02-01'].map((d) => listing(d, 5, { nse_amount: 5, nse_special: 0 }));
    const ask = (extra) => needsYou(indian({ dividendEvents: [...usual, listing('2026-08-01', 20, { nse_amount: 20, ...extra })] })).map((x) => x.text);
    const question = 'XYZ paid INR 20.00 a share on 1 Aug, more than twice its usual. Was part of it a one-off?';
    expect(ask({ nse_special: 0 })).toEqual([`${question} NSE lists it as ordinary.`]);
    expect(ask({ nse_special: null })).toEqual([question]);
    expect(ask({ nse_special: 15 })).toEqual([]);
  });

  it("lists where Yahoo and NSE differ over the last two years, newest first", () => {
    const at = (day, yahoo, nse, extra) => ({ symbol: 'XYZ.NS', exDate: day, currency: 'INR', yahoo, nse, ...extra });
    const built = indian({
      dividendEvents: [
        listing('2026-06-13', 1.26, { nse_amount: 1.3 }),
        listing('2026-07-01', 10, { nse_amount: 10.04 }), // within half a percent
        listing('2026-08-01', 7), // nothing of NSE's to compare
        listing('2026-08-10', 7, { nse_amount: 9, superseded_by: 'e-2026-08-01' }),
        listing('2024-11-02', 7, { nse_amount: 9 }), // over two years ago
        onlyNse('2026-10-27', 3), // seven days ago
        onlyNse('2026-10-28', 4), // six: Yahoo may list it yet
        onlyNse('2026-10-01', 5, { missed_checks: 2 }), // NSE dropped it
        listing('2026-09-01', 7, { nse_amount: 9, symbol: 'NOTOURS.NS' }),
        listing('2026-09-10', 6), // the same dividend, dated a day apart
        onlyNse('2026-09-11', 6),
      ],
    });
    expect(feedDifferences(built)).toEqual([at('2026-10-27', null, 3), at('2026-06-13', 1.26, 1.3)]);
    expect(feedDifferences(input())).toEqual([]);
  });

  // SHR-460: the units a declared dividend will be paid on.
  it("a declared dividend uses each split up to its ex-date that this holding's trades don't show", () => {
    const opening = { holding_id: 'h-us', kind: 'opening', trade_date: '2026-09-01', units: 10 };
    const splitTrade = (holding_id, trade_date) => ({ holding_id, kind: 'split', trade_date, units: 2 });
    const net = (effective_date, holdingTrades, symbol = 'ABC') => {
      const built = buildDividendInput({
        data: {
          holdings: [US], holdingDividends: [], holdingTrades, accounts: ACCOUNTS, fxRateHistory: RUPEES,
          dividendEvents: [{ id: 'e-dec', symbol: 'ABC', ex_date: '2026-11-17', pay_date: '2026-12-01', amount: 1, superseded_by: null, missed_checks: 0 }],
          dividendSplits: [{ symbol, effective_date, ratio: 2 }],
        },
        household: { inr_per_aed: 24 }, scopeMemberId: null, today: TODAY,
      });
      return comingUp(built)[0].net;
    };
    expect(net('2026-11-10', [opening])).toBe(14);
    expect(net('2026-11-01', [opening])).toBe(14);
    // Recorded, so today's units have it already; another holding's trade says nothing of this one.
    expect(net('2026-11-01', [opening, splitTrade('h-us', '2026-11-02')])).toBe(7);
    expect(net('2026-11-01', [opening, splitTrade('h-other', '2026-11-02')])).toBe(14);
    // Before the opening entry its units already had it.
    expect(net('2026-08-01', [opening])).toBe(7);
    // With no opening entry, only a split still to come is sure to be missing.
    expect(net('2026-11-01', [])).toBe(7);
    expect(net('2026-11-10', [])).toBe(14);
    expect(net('2026-11-10', [opening], 'XYZ')).toBe(7);
  });
});
