import { parseDay } from './day';
import { pendingClose } from './snapshots';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Stored monthly snapshots (completed months only) plus one live point for
// the current, still-open month computed from real account balances — so
// history and "now" always agree, since "now" isn't a snapshot at all.
export function buildNetWorthSeries(snapshots, liveAssets, liveLiabilities, now = new Date()) {
  const series = snapshots.map((s) => {
    const d = parseDay(s.snapshot_date);
    return {
      date: d,
      label: `${MONTH_LABELS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
      assets: Number(s.assets),
      liabilities: Number(s.liabilities),
      net: Number(s.assets) - Number(s.liabilities),
      isLive: false,
    };
  });
  const liveDate = new Date(now.getFullYear(), now.getMonth(), 1);
  series.push({
    date: liveDate,
    label: `${MONTH_LABELS[liveDate.getMonth()]} ${String(liveDate.getFullYear()).slice(2)}`,
    assets: liveAssets,
    liabilities: liveLiabilities,
    net: liveAssets - liveLiabilities,
    isLive: true,
  });
  return series.sort((a, b) => a.date - b.date);
}

// The growth chart's month labels, as the prototype sets them (grownCard):
// every third month from the first, and Today last. A month that would crowd
// Today is left out.
export function trendLabels(series) {
  const labels = {};
  series.forEach((p, i) => {
    if (i % 3 === 0 && i < series.length - 2) labels[i] = p.label;
  });
  if (series.length > 0) labels[series.length - 1] = 'Today';
  return labels;
}

// Change from N months before the latest point to the latest point, using
// whatever close is nearest to that target month (there may be gaps). Today's
// own point is never the baseline: with the month just ended unclosed it was
// the nearest, and no change showed (SHR-463).
export function changeOverMonths(series, monthsAgo) {
  if (series.length < 2) return null;
  const latest = series[series.length - 1];
  const targetTime = new Date(latest.date.getFullYear(), latest.date.getMonth() - monthsAgo, 1).getTime();
  let closest = null;
  let closestDiff = Infinity;
  for (const point of series.slice(0, -1)) {
    const diff = Math.abs(point.date.getTime() - targetTime);
    if (diff < closestDiff) {
      closest = point;
      closestDiff = diff;
    }
  }
  if (!closest) return null;
  const monthsSpanned = Math.round((latest.date - closest.date) / (30.44 * 86400000));
  if (monthsSpanned < monthsAgo * 0.75) return null; // not enough history yet
  const absolute = latest.net - closest.net;
  const pct = closest.net !== 0 ? absolute / Math.abs(closest.net) : null;
  return { absolute, pct, from: closest, to: latest };
}

// A past month by name, with the year of one 12 months old or more, which its
// month alone would place a year late (SHR-472, SHR-481).
export function monthName(date, now = new Date()) {
  const monthsOld = (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth();
  return date.toLocaleDateString('en-GB', { month: 'long', year: monthsOld >= 12 ? 'numeric' : undefined });
}

// What changeOverMonths(series, 1) is measured from, in words: the month just
// ended's close is "this month"; with that month unclosed the change reaches
// back further, and says from when (SHR-387, SHR-424).
export function changeCaption(change, snapshots, now = new Date()) {
  if (!change || !pendingClose(snapshots, now)) return 'this month';
  return `since ${monthName(change.from.date, now)} closed`;
}
