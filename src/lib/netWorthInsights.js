import { accountValueAed } from './accounts';
import { scopedValue } from './scope';
import { scopedHoldingValue, visibleHoldings } from './holdings';
import { isAwaitingFirstValuation } from './valuation';
import { visibleAccounts } from '../screens/overviewMath';

// What Net worth says about the figure beyond the figure (docs/decisions.md,
// "Net worth says what changed"): where it changed since a month was closed,
// how much of it can be reached, how much is owed against it, and the next
// round number ahead of it.

// The groups a net worth is split into, in the order they are listed. A debt
// group counts against the total, so a balance that went down there is a gain.
export const PART_GROUPS = [
  { key: 'cash', label: 'Cash and bank', debt: false },
  { key: 'deposits', label: 'Fixed deposits', debt: false },
  { key: 'investments', label: 'Investments', debt: false },
  { key: 'schemes', label: 'Schemes', debt: false },
  { key: 'other', label: 'Other assets', debt: false },
  { key: 'cards', label: 'Credit cards', debt: true },
  { key: 'loans', label: 'Loans', debt: true },
];

const GROUP_OF_TYPE = {
  checking: 'cash',
  savings: 'cash',
  cash: 'cash',
  fd: 'deposits',
  broker_funds: 'investments',
  investment: 'schemes',
  other: 'other',
  credit_card: 'cards',
  loan: 'loans',
};

// The net worth split into its groups, in AED, counted exactly as the total
// counts it (overviewMath.netWorthSummary): an account not converted to AED
// and a holding never valued are left out, so the assets' groups add up to
// the assets and the debts' to the liabilities. Broker funds sit with the
// holdings they are waiting to buy; schemes are the investment-type accounts
// (a PPF, a provident fund) whose money is held by a rule.
export function netWorthParts(accounts = [], holdings = [], scopeMemberId = null) {
  const parts = Object.fromEntries(PART_GROUPS.map((g) => [g.key, 0]));
  for (const a of visibleAccounts(accounts, scopeMemberId)) {
    const aed = accountValueAed(a);
    if (aed === null) continue;
    parts[GROUP_OF_TYPE[a.type] ?? 'other'] += scopedValue(aed, a, scopeMemberId);
  }
  for (const h of visibleHoldings(holdings, scopeMemberId)) {
    if (isAwaitingFirstValuation(h)) continue;
    parts.investments += scopedHoldingValue(h, scopeMemberId);
  }
  return parts;
}

// The parts a closed month stores: rounded to fils, as the totals beside them
// are, and only the groups that hold something.
export function storedParts(parts) {
  return Object.fromEntries(
    Object.entries(parts)
      .filter(([, v]) => Math.abs(v) >= 0.005)
      .map(([k, v]) => [k, Math.round(v * 100) / 100]),
  );
}

// The latest closed month that remembers its parts, or null.
export function lastSnapshotWithParts(snapshots = []) {
  const withParts = snapshots.filter((s) => s.parts && typeof s.parts === 'object' && !Array.isArray(s.parts));
  if (withParts.length === 0) return null;
  return withParts.reduce((a, b) => (String(b.snapshot_date) > String(a.snapshot_date) ? b : a));
}

// What changed from one set of parts to another, as each group's effect on
// net worth: an asset that grew adds, a debt that grew takes away, and a
// debt paid down adds. Groups that did not move are left out; the rest are
// listed biggest effect first, and `total` is the change in net worth.
export function whatChanged(fromParts = {}, toParts = {}) {
  const rows = [];
  let total = 0;
  for (const g of PART_GROUPS) {
    const from = Number(fromParts[g.key] ?? 0);
    const to = Number(toParts[g.key] ?? 0);
    const effect = g.debt ? from - to : to - from;
    total += effect;
    if (Math.abs(effect) < 0.5) continue;
    rows.push({ key: g.key, label: g.label, debt: g.debt, from, to, effect });
  }
  rows.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  return { rows, total };
}

// How much of the assets could be reached within days (cash, bank balances,
// investments that can be sold, broker funds) and how much is held until a
// date or a rule lets it go (deposits, schemes, everything else).
export function liquidity(parts) {
  const liquid = Math.max(0, parts.cash) + Math.max(0, parts.investments);
  const locked = Math.max(0, parts.deposits) + Math.max(0, parts.schemes) + Math.max(0, parts.other);
  const all = liquid + locked;
  return { liquid, locked, share: all > 0 ? liquid / all : null };
}

// What is owed as a share of what is owned. Under 30% is healthy, under 50%
// is worth watching, and above that the debts are a large claim on the
// assets. Null when there are no assets to measure against.
export function debtToAssets(assets, liabilities) {
  if (!(assets > 0)) return null;
  const ratio = Math.max(0, liabilities) / assets;
  const tone = ratio < 0.3 ? 'healthy' : ratio < 0.5 ? 'watch' : 'high';
  const label = { healthy: 'Healthy', watch: 'Worth watching', high: 'High' }[tone];
  return { ratio, tone, label };
}

// The round numbers a milestone is chosen from: 10k, 25k, 50k, 100k, 250k
// and so on, in whatever currency the figures are shown in.
function ladder() {
  const steps = [];
  for (let k = 4; k <= 10; k += 1) for (const m of [1, 2.5, 5]) steps.push(m * 10 ** k);
  return steps;
}

const MONTH_MS = 30.44 * 86400000;

// The next round number above the net worth, how far along the way from the
// last one it is, and when it would be reached at the pace of the past year:
// the change between the oldest point within twelve months and today, per
// month. No date is promised without two points a month apart or when the
// pace is not upwards. `scale` turns AED into the currency on screen, so the
// milestone is a round number there; what comes back is in AED again.
export function nextMilestone(netAed, series = [], scale = 1) {
  const net = netAed * scale;
  const steps = ladder();
  const target = steps.find((s) => s > net);
  if (target === undefined) return null;
  const below = [...steps].reverse().find((s) => s <= net) ?? 0;
  const progress = target > below ? Math.max(0, (net - below) / (target - below)) : 0;
  const result = { target: target / scale, from: below / scale, remaining: (target - net) / scale, progress, pace: null, months: null, eta: null };

  const latest = series[series.length - 1];
  if (!latest) return result;
  const yearAgo = new Date(latest.date.getFullYear(), latest.date.getMonth() - 12, 1).getTime();
  const first = series.find((p) => p.date.getTime() >= yearAgo);
  const span = first ? (latest.date - first.date) / MONTH_MS : 0;
  if (!first || first === latest || span < 0.9) return result;
  const pace = (latest.net - first.net) / span;
  result.pace = pace;
  if (pace <= 0) return result;
  const months = Math.ceil((target / scale - netAed) / pace);
  result.months = months;
  result.eta = new Date(latest.date.getFullYear(), latest.date.getMonth() + months, 1);
  return result;
}
