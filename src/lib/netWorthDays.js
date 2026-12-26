// Net worth day by day: what the nightly job recorded (net_worth_days), and
// today worked out live, so the line always ends on the figure shown.
import { householdToday, parseDay } from './day';

const DAY = 86400000;
const short = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).replace('Sept', 'Sep');

export function dailyNetWorth(rows = [], liveNet, now = new Date()) {
  const today = householdToday(now);
  return [
    ...rows
      .filter((r) => String(r.day) < today)
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .map((r) => ({ key: r.day, date: parseDay(r.day), label: short(parseDay(r.day)), value: Number(r.assets) - Number(r.liabilities) })),
    { key: today, date: parseDay(today), label: 'Today', value: liveNet },
  ];
}

// The points of the last `days` days; every one with none given.
export function lastDays(points, days) {
  if (!days || points.length === 0) return points;
  const from = points[points.length - 1].date.getTime() - days * DAY;
  return points.filter((p) => p.date.getTime() >= from);
}

// The change over the points shown, and what it is measured from in words.
// Null with one point: there is nothing to compare today with.
export function changeAcross(points) {
  if (points.length < 2) return null;
  const from = points[0];
  const to = points[points.length - 1];
  return { absolute: to.value - from.value, pct: from.value !== 0 ? (to.value - from.value) / Math.abs(from.value) : null, since: from.label };
}
