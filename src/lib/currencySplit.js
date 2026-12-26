// What the household owns, by the currency it is held in: accounts in theirs,
// holdings in the one they are priced in. Counted as net worth counts them, so
// the parts add up to its assets.
import { accountValueAed, isArchived, isLiabilityAccount } from './accounts';
import { scopedHoldingValue, visibleHoldings } from './holdings';
import { scopedValue } from './scope';
import { isAwaitingFirstValuation } from './valuation';

const KNOWN = [
  { id: 'AED', label: 'Dirhams', colour: 'k3' },
  { id: 'USD', label: 'Dollars', colour: 'k1' },
  { id: 'INR', label: 'Rupees', colour: 'k2' },
];
const codeOf = (row) => String(row.currency ?? 'AED').toUpperCase();

/**
 * `parts`: each currency with something in it, in AED, biggest first.
 * `rupee`: what is owned in rupees less what is owed in them, which is what a
 * move in the rupee acts on.
 */
export function currencySplit(accounts = [], holdings = [], scopeMemberId = null) {
  const sums = new Map();
  let owedInRupees = 0;
  const add = (code, value) => sums.set(code, (sums.get(code) ?? 0) + value);
  for (const a of accounts) {
    if (isArchived(a) || !(scopeMemberId === null || a.is_shared || a.owner_member_id === scopeMemberId)) continue;
    const aed = accountValueAed(a);
    if (aed === null) continue;
    const value = scopedValue(aed, a, scopeMemberId);
    if (!isLiabilityAccount(a)) add(codeOf(a), value);
    else if (codeOf(a) === 'INR') owedInRupees += value;
  }
  for (const h of visibleHoldings(holdings, scopeMemberId)) if (!isAwaitingFirstValuation(h)) add(codeOf(h), scopedHoldingValue(h, scopeMemberId));
  const parts = [...sums]
    .filter(([, value]) => value > 0.5)
    .map(([id, value]) => ({ ...(KNOWN.find((c) => c.id === id) ?? { id, label: id, colour: 'k0' }), value }))
    .sort((a, b) => b.value - a.value || KNOWN.findIndex((c) => c.id === a.id) - KNOWN.findIndex((c) => c.id === b.id));
  return { parts, total: parts.reduce((s, p) => s + p.value, 0), rupee: (sums.get('INR') ?? 0) - owedInRupees };
}
