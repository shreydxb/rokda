import { afterEach, describe, it, expect, vi } from 'vitest';
import { parseDay } from './day';
import { buildNetWorthSeries, changeCaption, changeOverMonths, trendLabels } from './netWorth';

// The growth chart's month labels, as the prototype's grownCard sets them
// (SHR-387).
describe('trendLabels', () => {
  const series = (n) => Array.from({ length: n }, (_, i) => ({ label: `M${i}` }));
  it('names every third month and Today last', () => {
    expect(trendLabels(series(8))).toEqual({ 0: 'M0', 3: 'M3', 7: 'Today' });
  });
  it('leaves out a month that would crowd Today', () => {
    expect(trendLabels(series(5))).toEqual({ 0: 'M0', 4: 'Today' });
  });
  it('names only Today with nothing closed', () => {
    expect(trendLabels(series(1))).toEqual({ 0: 'Today' });
  });
});

// A close's date is a calendar day: read as midnight UTC, it was the evening
// before in New York, and the close was labelled the month before (SHR-467).
describe('buildNetWorthSeries', () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each(['America/New_York', 'UTC', 'Asia/Dubai'])('names a close by its own month in %s', (zone) => {
    vi.stubEnv('TZ', zone);
    const [close] = buildNetWorthSeries([{ snapshot_date: '2026-10-01', assets: 1000, liabilities: 0 }], 2000, 0, new Date(2026, 11, 21));
    expect(close.label).toBe('Oct 26');
    expect(close.date).toEqual(new Date(2026, 9, 1));
  });
});

// What the change beside today's net worth is measured from, in words (SHR-387
// on Wealth; Overview said "this month" whatever the baseline, SHR-424).
describe('changeCaption', () => {
  const now = new Date(2026, 11, 21);
  const from = (m) => ({ from: { date: new Date(2026, m, 1) } });
  it('says this month when the month just ended is closed', () => {
    expect(changeCaption(from(10), [{ snapshot_date: '2026-11-01' }], now)).toBe('this month');
  });
  it('names the close it reaches back to when the month just ended is not closed', () => {
    expect(changeCaption(from(9), [{ snapshot_date: '2026-10-01' }], now)).toBe('since October closed');
  });
  // "Since October closed" read as last October when the close was a year
  // older (SHR-472).
  it.each([
    ['2026-01-01', 'since January closed'],
    ['2025-12-01', 'since December 2025 closed'],
    ['2025-10-01', 'since October 2025 closed'],
  ])('gives the year of a close 12 months old or more: %s', (date, caption) => {
    expect(changeCaption({ from: { date: parseDay(date) } }, [{ snapshot_date: date }], now)).toBe(caption);
  });
});

// Today's point is dated the 1st of this month, so with the month just ended
// unclosed it was the nearest to "a month ago" and no change showed (SHR-463).
describe('changeOverMonths', () => {
  const closes = (...dates) => dates.map((snapshot_date, i) => ({ snapshot_date, assets: 1000 + i * 100, liabilities: 0 }));
  const change = (snapshots, now, months) => changeOverMonths(buildNetWorthSeries(snapshots, 2000, 0, now), months);
  it.each([
    ['21 Dec with only October closed', new Date(2026, 11, 21), '2026-10-01', 'since October closed'],
    ['10 Mar with only January closed', new Date(2027, 2, 10), '2027-01-01', 'since January closed'],
  ])('measures from the latest close: %s', (_, now, date, caption) => {
    const snapshots = closes(date);
    const result = change(snapshots, now, 1);
    expect(result).toMatchObject({ absolute: 1000, pct: 1 });
    expect(changeCaption(result, snapshots, now)).toBe(caption);
  });
  it('measures from the month just ended when it is closed', () => {
    expect(change(closes('2026-10-01', '2026-11-01'), new Date(2026, 11, 21), 1).absolute).toBe(900);
  });
  it('gives the 12-month change from the close a year back, and none without enough history', () => {
    const now = new Date(2026, 11, 21);
    expect(change(closes('2025-12-01', '2026-10-01'), now, 12).absolute).toBe(1000);
    expect(change(closes('2026-04-01', '2026-10-01'), now, 12)).toBeNull();
  });
  it('has no change with nothing closed', () => {
    expect(change([], new Date(2026, 11, 21), 1)).toBeNull();
  });
});
