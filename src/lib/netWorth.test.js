import { describe, it, expect } from 'vitest';
import { changeCaption, trendLabels } from './netWorth';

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
});
