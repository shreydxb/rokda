// Net worth day by day: what was recorded (the nightly job's net_worth_days,
// and any closed month from before it), and today worked out live, so the line
// always ends on the figure shown.
import { householdToday, isoDay, parseDay } from './day';
import { GROUP_OF_TYPE } from './netWorthInsights';

const DAY = 86400000;
const labelOf = (d, now) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).replace('Sept', 'Sep');

// A night's parts, kept by account type and asset class, in the groups a
// closed month keeps (netWorthInsights.js PART_GROUPS), so either can be set
// against today's.
function nightParts(parts) {
  if (!parts?.accounts && !parts?.holdings) return null;
  const out = {};
  const add = (key, value) => (out[key] = (out[key] ?? 0) + Number(value));
  for (const [type, value] of Object.entries(parts.accounts ?? {})) add(GROUP_OF_TYPE[type] ?? 'other', value);
  for (const value of Object.values(parts.holdings ?? {})) add('investments', value);
  return out;
}

// A closed month is stored under its first day (snapshots.js) and says how it
// ended, so its point is its last.
const lastDayOf = (snapshotDate) => {
  const [y, m] = String(snapshotDate).split('-').map(Number);
  return isoDay(new Date(y, m, 0));
};

/** Every recorded day once, a night before a closed month of the same day. */
export function recordedDays(nights = [], snapshots = []) {
  const byDay = new Map();
  for (const s of snapshots) byDay.set(lastDayOf(s.snapshot_date), { ...s, day: lastDayOf(s.snapshot_date), parts: s.parts && typeof s.parts === 'object' && !Array.isArray(s.parts) ? s.parts : null });
  for (const n of nights) byDay.set(String(n.day), { ...n, parts: nightParts(n.parts) });
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}

/** The points of the line. `live` is netWorthSummary's answer for today. */
export function dailyNetWorth(records = [], live, now = new Date()) {
  const today = householdToday(now);
  const point = (r) => ({ key: r.day, date: parseDay(r.day), label: labelOf(parseDay(r.day), now), value: Number(r.assets) - Number(r.liabilities), assets: Number(r.assets), liabilities: Number(r.liabilities), parts: r.parts ?? null, takenAt: r.created_at ?? null });
  return [
    ...records.filter((r) => String(r.day) < today).map(point),
    { key: today, date: parseDay(today), label: 'Today', value: live.netWorth, assets: live.assets, liabilities: live.liabilities, parts: null, takenAt: null, isLive: true },
  ];
}

// The points of the last `days` days; every one with none given. With nothing
// recorded in them, the last record before, so there is something to compare.
export function lastDays(points, days) {
  if (!days || points.length === 0) return points;
  const from = points[points.length - 1].date.getTime() - days * DAY;
  const inside = points.filter((p) => p.date.getTime() >= from);
  return inside.length >= 2 ? inside : points.slice(-2);
}

// The ranges Home and Net worth offer, and the points one shows.
export const RANGES = [
  { id: '30', label: '1M', days: 30 },
  { id: '91', label: '3M', days: 91 },
  { id: '365', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: null },
];
export const inRange = (points, range) => lastDays(points, RANGES.find((r) => r.id === range).days);

// The change over the points shown, and what it is measured from in words.
// Null with one point: there is nothing to compare today with.
export function changeAcross(points) {
  if (points.length < 2) return null;
  const from = points[0];
  const to = points[points.length - 1];
  return { absolute: to.value - from.value, pct: from.value !== 0 ? (to.value - from.value) / Math.abs(from.value) : null, since: from.label };
}

// The last record of each month, newest first, today at the top: the line as
// a table.
export function byMonth(points) {
  const last = new Map();
  for (const p of points) last.set(p.isLive ? 'today' : p.key.slice(0, 7), p);
  return [...last.values()].reverse();
}

/**
 * Dated points laid out a day apart, so a gap in the record is as wide as the
 * time it covers. `values` has a number on a recorded day and null between;
 * `near` finds the recorded day for one picked, on in the direction the pick
 * is moving from `from`; `ticks` name about five days along the foot.
 */
export function onDays(points) {
  const start = points[0].date.getTime();
  const indexOf = (p) => Math.round((p.date.getTime() - start) / DAY);
  const count = indexOf(points[points.length - 1]) + 1;
  const values = Array(count).fill(null);
  const at = new Map();
  for (const p of points) {
    values[indexOf(p)] = p.value;
    at.set(indexOf(p), p);
  }
  const known = [...at.keys()];
  const near = (i, from = null) => {
    if (i === null) return null;
    if (at.has(i)) return i;
    const ahead = known.find((k) => k > i);
    const behind = known.findLast((k) => k < i);
    if (from !== null && from !== i) return i > from ? ahead : behind;
    return i - behind <= ahead - i ? behind : ahead;
  };
  const months = count > 300;
  const step = Math.max(1, Math.ceil((count - 1) / 5));
  const ticks = [];
  for (let i = 0; i < count - 1 - step / 2; i += step) {
    const d = new Date(points[0].date.getFullYear(), points[0].date.getMonth(), points[0].date.getDate() + i);
    ticks.push({ i, label: d.toLocaleDateString('en-GB', months ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }).replace('Sept', 'Sep') });
  }
  ticks.push({ i: count - 1, label: points[points.length - 1].isLive ? 'Today' : points[points.length - 1].label });
  return { count, values, near, point: (i) => at.get(i) ?? null, ticks };
}
