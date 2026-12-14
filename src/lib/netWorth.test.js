import { describe, it, expect } from 'vitest';
import { trendLabels } from './netWorth';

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
