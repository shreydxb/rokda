import { describe, expect, it } from 'vitest';
import { callSummary, usdText } from './aiCalls';

describe('callSummary', () => {
  it('counts calls, those without error and what they cost, by day, latest first', () => {
    const s = callSummary([
      { occurred_at: '2026-12-10T08:00:00Z', success: true, cost: 0.0002 },
      { occurred_at: '2026-12-10T09:00:00Z', success: false, cost: null },
      { occurred_at: '2026-12-11T08:00:00Z', success: true, cost: '0.0003' },
      { occurred_at: '2026-12-11T09:00:00Z', success: true, cost: 0 },
    ]);
    expect(s.calls).toBe(4);
    expect(s.withoutError).toBe(0.75);
    expect(s.cost).toBeCloseTo(0.0005);
    expect(s.costUnknown).toBe(1);
    expect(s.days.map((d) => [d.day, d.calls, d.costUnknown])).toEqual([
      ['2026-12-11', 2, 0],
      ['2026-12-10', 2, 1],
    ]);
    expect(s.days[0].cost).toBeCloseTo(0.0003);
  });

  it('counts a call on the household day it happened in Dubai', () => {
    expect(callSummary([{ occurred_at: '2026-12-10T21:00:00Z', success: true, cost: 0.1 }]).days[0].day).toBe('2026-12-11');
  });

  it('has nothing to say about no calls', () => {
    expect(callSummary([])).toEqual({ calls: 0, withoutError: null, cost: 0, costUnknown: 0, days: [] });
  });
});

describe('usdText', () => {
  it('shows a fraction of a cent to four places and dollars to the cent', () => {
    expect(usdText(0.00042)).toBe('US$ 0.0004');
    expect(usdText(0.0123)).toBe('US$ 0.0123');
    expect(usdText(2.5)).toBe('US$ 2.50');
    expect(usdText(0)).toBe('US$ 0');
    expect(usdText(null)).toBe('');
  });
});
