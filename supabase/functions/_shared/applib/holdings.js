// Synced copy of src/lib/holdings.js -- see scope.js in this same directory
// for why. Extended beyond the original trim (visibleHoldings,
// scopedHoldingValue only) to cover what the Telegram assistant's
// get_holdings tool needs: gain/loss, allocation by class, and range
// performance against holding_value_history.
import { scopedValue } from './scope.js';
import { parseDay } from './day.js';
import { isAwaitingFirstValuation } from './valuation.js';

const GROUPS = {
  us_equity: 'Global',
  intl_equity: 'Global',
  uae_equity: 'UAE',
  india_equity: 'India',
  india_mf: 'India',
  crypto: 'Crypto',
  sukuk: 'Sukuk',
  cash: 'Cash',
  commodity: 'Commodities',
};

export function groupOf(assetClass) {
  return GROUPS[assetClass] ?? 'Other';
}

export function visibleHoldings(holdings, scopeMemberId, group) {
  return holdings.filter((h) => {
    if (!(scopeMemberId === null || h.is_shared || h.owner_member_id === scopeMemberId)) return false;
    if (group && group !== 'All' && groupOf(h.asset_class) !== group) return false;
    return true;
  });
}

// A holding sold down to nothing after its trade history started: kept, so
// its sales and what they made stay on record, but no longer one of the
// holdings the household has (SHR-367). A holding never traded is edited by
// hand, and a zero there is just a figure someone typed, not a sale.
export function isClosedHolding(holding) {
  return Number(holding?.trades_version) > 0 && holding.quantity != null && Number(holding.quantity) === 0;
}

export function scopedHoldingValue(holding, scopeMemberId) {
  return scopedValue(holding.value_aed, holding, scopeMemberId);
}

export function scopedInvestedValue(holding, scopeMemberId) {
  if (holding.invested_value_aed == null) return null;
  return scopedValue(holding.invested_value_aed, holding, scopeMemberId);
}

// P&L in absolute AED and percent -- null when there's no real invested
// figure to compare against (most holdings today, until entered manually or
// backed by a real broker import), rather than guessing a cost basis.
export function holdingGain(holding, scopeMemberId) {
  // A holding that has never been valued stores 0 because the column demands
  // a number, not because it is worth nothing. Comparing that placeholder
  // against a real cost basis reported a 100% loss on a brand-new holding
  // (QA #6). There is no valuation to compare, so there is no gain to report.
  if (isAwaitingFirstValuation(holding)) return null;
  const invested = scopedInvestedValue(holding, scopeMemberId);
  if (invested === null || invested === 0) return null;
  const value = scopedHoldingValue(holding, scopeMemberId);
  const absolute = value - invested;
  return { absolute, pct: absolute / invested };
}

export function allocationByClass(holdings, scopeMemberId) {
  const totals = new Map();
  let grandTotal = 0;
  // A holding with no confirmed valuation is left out, as the Value figure
  // and the concentration leave it out: a feed price with no quote time
  // stores a value but no priced_at, and the bar added it to a total the
  // figure beside it didn't (SHR-387).
  for (const h of holdings) {
    if (isAwaitingFirstValuation(h)) continue;
    const v = scopedHoldingValue(h, scopeMemberId);
    totals.set(h.asset_class, (totals.get(h.asset_class) ?? 0) + v);
    grandTotal += v;
  }
  return [...totals.entries()]
    .map(([assetClass, value]) => ({ assetClass, value, share: grandTotal > 0 ? value / grandTotal : 0 }))
    .sort((a, b) => b.value - a.value);
}

const RANGE_DAYS = { '1W': 7, '1M': 30, '3M': 90, '6M': 180, '1Y': 365, '5Y': 1825 };

export function rangeStartDate(range, now = new Date()) {
  if (range === 'YTD') return new Date(now.getFullYear(), 0, 1);
  const days = RANGE_DAYS[range];
  return new Date(now.getTime() - days * 86400000);
}

// Value of one holding as of the closest history point at/before `date`.
// Returns null if no history point exists that early (range not covered).
// A stored day is a calendar day (parseDay): read as a UTC instant it began
// at 04:00 in Dubai, so a range's starting value changed at 04:00 (outside
// review, B-05).
function valueAsOf(history, holdingId, date) {
  const points = history.filter((p) => p.holding_id === holdingId && parseDay(p.as_of) <= date);
  if (points.length === 0) return null;
  return points.reduce((latest, p) => (parseDay(p.as_of) > parseDay(latest.as_of) ? p : latest)).value_aed;
}

// How much the portfolio's VALUE moved over a range: sums each visible
// holding's start value (from history) and current value, scoped, then diffs
// the totals -- so shared holdings split correctly and the result is
// value-weighted. Returns unavailable if any holding lacks history reaching
// that far back, rather than silently computing from a partial subset.
//
// This is not investment performance, and it was named `portfolioGain` and
// shown as a gain until QA #5 pointed out what that means in practice: start
// a range holding AED 10,000, add AED 5,000 at an unchanged price, and it
// reported +AED 5,000 / +50% when the investments earned nothing. A
// withdrawal becomes a "loss" the same way.
//
// The arithmetic is not fixable from here. Two market values cannot tell
// deposits apart from appreciation; a real return needs dated contributions
// and withdrawals, which nothing in this app records yet (holding_value_history
// stores values, not flows). So the function says what it actually computes,
// in its name and in the `includesContributions` flag every caller renders,
// rather than continuing to call a number a gain when it is not one.
export function portfolioValueChange(holdings, history, range, scopeMemberId, now = new Date()) {
  const startDate = rangeStartDate(range, now);
  let startTotal = 0;
  let nowTotal = 0;
  let coveredCount = 0;
  // Holdings with no value at the range start, named so the screen can say
  // why there is no change rather than only that there is not enough history.
  const missing = [];
  for (const h of holdings) {
    const startRaw = valueAsOf(history, h.id, startDate);
    const nowValue = scopedHoldingValue(h, scopeMemberId);
    nowTotal += nowValue;
    if (startRaw !== null) {
      coveredCount += 1;
      startTotal += scopedValue(startRaw, h, scopeMemberId);
    } else {
      missing.push(h.name);
    }
  }
  if (coveredCount === 0 || coveredCount < holdings.length) {
    return { available: coveredCount > 0 && coveredCount === holdings.length, nowTotal, startTotal: null, absolute: null, pct: null, includesContributions: true, missing };
  }
  const absolute = nowTotal - startTotal;
  const pct = startTotal > 0 ? absolute / startTotal : null;
  return { available: true, nowTotal, startTotal, absolute, pct, includesContributions: true, missing };
}
