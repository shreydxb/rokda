// The map of holdings (Wealth -> Investments): each one's size is what it is
// worth and its colour how it moved, today or since it was bought, grouped by
// where the money is. The groups and their names are Home's (lib/madeOf.js).
import { holdingGain, scopedHoldingValue } from './holdings';
import { HOLDING_KIND, KINDS } from './madeOf';
import { isAwaitingFirstValuation } from './valuation';

// Where a move is coloured in full: 3% in a day, 40% since it was bought.
export const FULL = { today: 0.03, gain: 0.4 };

/** `holdings` are the ones held, already narrowed to who is in view. */
export function mapGroups(holdings, scopeMemberId = null) {
  const groups = new Map();
  for (const h of holdings) {
    if (isAwaitingFirstValuation(h)) continue;
    const value = scopedHoldingValue(h, scopeMemberId);
    if (!(value > 0)) continue;
    // A failed refresh leaves the last day's move behind: it isn't today's.
    const failed = Boolean(h.price_provider && h.price_fetch_error);
    const today = !failed && h.day_change_pct != null ? Number(h.day_change_pct) / 100 : null;
    const gain = holdingGain(h, scopeMemberId);
    const kind = HOLDING_KIND[h.asset_class] ?? 'other';
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push({ id: h.id, name: h.name, value, today, todayAed: today === null ? null : value - value / (1 + today), gain: gain?.pct ?? null, gainAed: gain?.absolute ?? null });
  }
  return [...groups]
    .map(([id, tiles]) => ({ id, label: KINDS.find((k) => k.id === id).label, colour: KINDS.find((k) => k.id === id).colour, value: tiles.reduce((s, t) => s + t.value, 0), tiles: tiles.sort((a, b) => b.value - a.value) }))
    .sort((a, b) => b.value - a.value);
}

/** What helped most and what held it back, by money: up to two of each. `by` is 'today' or 'gain'. */
export function movers(groups, by) {
  const key = by === 'today' ? 'todayAed' : 'gainAed';
  const moved = groups.flatMap((g) => g.tiles).filter((t) => Math.abs(t[key] ?? 0) >= 0.5);
  return {
    up: moved.filter((t) => t[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 2),
    down: moved.filter((t) => t[key] < 0).sort((a, b) => a[key] - b[key]).slice(0, 2),
  };
}

// A move's colour: green up, red down, stronger for more, grey for none or
// for a move that isn't known.
export function tileColour(move, full) {
  if (move === null || !Number.isFinite(move) || Math.abs(move) < 0.00005) return 'var(--map-mid)';
  const share = Math.min(1, Math.abs(move) / full);
  return `color-mix(in oklab, var(--map-${move > 0 ? 'up' : 'down'}) ${Math.round(15 + share * 85)}%, var(--map-mid))`;
}

// An asset class in its place's colour, as Home's bar has it: two classes of
// one place (US and other world shares) are two shades of it.
const pale = (k) => `color-mix(in oklab, var(--${k}) 50%, var(--surface))`;
const CLASS_COLOURS = { us_equity: 'var(--k1)', intl_equity: pale('k1'), india_equity: 'var(--k2)', india_mf: pale('k2'), commodity: 'var(--k4)', uae_equity: 'var(--k6)', crypto: 'var(--k5)', sukuk: 'var(--k7)', cash: 'var(--k3)' };
export const classColour = (assetClass) => CLASS_COLOURS[assetClass] ?? 'var(--k0)';
