// What the household's assets are made of, in the few kinds worth telling
// apart, for Home's bar under net worth. Counted exactly as net worth is
// (screens/overviewMath.js netWorthSummary), so the parts add up to its assets.
import { accountValueAed, isArchived, isCashAccount, isLiabilityAccount } from './accounts';
import { scopedHoldingValue, visibleHoldings } from './holdings';
import { scopedValue } from './scope';
import { isAwaitingFirstValuation } from './valuation';

export const KINDS = [
  { id: 'cash', label: 'Cash', colour: 'k3' },
  { id: 'world', label: 'World shares', colour: 'k1' },
  { id: 'india', label: 'India shares and funds', colour: 'k2' },
  { id: 'deposits', label: 'Deposits and PPF', colour: 'k7' },
  { id: 'gold', label: 'Gold and commodities', colour: 'k4' },
  { id: 'broker', label: 'Waiting at brokers', colour: 'k5' },
  { id: 'other', label: 'Everything else', colour: 'k0' },
];
export const HOLDING_KIND = { us_equity: 'world', intl_equity: 'world', india_equity: 'india', india_mf: 'india', commodity: 'gold', cash: 'cash' };

function accountKind(a) {
  if (isCashAccount(a)) return 'cash';
  if (a.type === 'fd' || a.scheme === 'ppf') return 'deposits';
  if (a.type === 'broker_funds') return 'broker';
  return 'other';
}

export function madeOf(accounts = [], holdings = [], scopeMemberId = null) {
  const sums = new Map();
  const add = (kind, value) => sums.set(kind, (sums.get(kind) ?? 0) + value);
  for (const a of accounts) {
    if (isArchived(a) || isLiabilityAccount(a)) continue;
    if (!(scopeMemberId === null || a.is_shared || a.owner_member_id === scopeMemberId)) continue;
    const value = accountValueAed(a);
    if (value !== null) add(accountKind(a), scopedValue(value, a, scopeMemberId));
  }
  for (const h of visibleHoldings(holdings, scopeMemberId)) {
    if (!isAwaitingFirstValuation(h)) add(HOLDING_KIND[h.asset_class] ?? 'other', scopedHoldingValue(h, scopeMemberId));
  }
  // An overdrawn account can't be a slice of a bar; it is still in net worth.
  return KINDS.map((k) => ({ ...k, value: sums.get(k.id) ?? 0 })).filter((k) => k.value > 0.5);
}
