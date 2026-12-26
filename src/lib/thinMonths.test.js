import { describe, expect, it } from 'vitest';
import { thinMonthKeys } from './thinMonths';
import { closedMonths } from './forecast';
import { trailingAverageByCategory } from './insights';
import { runwaySummary } from '../screens/overviewMath';

const thin = (counts) => [...thinMonthKeys(new Map(Object.entries(counts)))];
// `n` records of 10 each in a month.
const month = (key, n, amount = -10) => Array.from({ length: n }, (_, i) => ({ id: `${key}-${i}`, occurred_at: `${key}-${String((i % 28) + 1).padStart(2, '0')}`, amount, kind: 'expense', category_id: 'food', is_shared: true }));
const NOW = new Date(2027, 0, 1, 12);
const YEAR = [...month('2026-08', 100), ...month('2026-09', 100), ...month('2026-10', 100), ...month('2026-11', 60), ...month('2026-12', 5)];

describe('thinMonthKeys', () => {
  it('finds a month under a third of the usual, and leaves a slower one alone', () => {
    expect(thin({ '2026-08': 118, '2026-09': 94, '2026-10': 115, '2026-11': 47, '2026-12': 5 })).toEqual(['2026-12']);
  });
  it('says nothing without a habit to compare with', () => {
    expect(thin({ a: 100, b: 2 })).toEqual([]);
    expect(thin({ a: 9, b: 8, c: 1 })).toEqual([]);
  });
});

describe('a thin month is left out of every average', () => {
  it('the plan and dividends (closedMonths)', () => {
    expect([...closedMonths(YEAR, NOW).keys()]).toEqual(['2026-08', '2026-09', '2026-10', '2026-11']);
  });
  it('the usual month (trailingAverageByCategory)', () => {
    const { averages, monthsWithData } = trailingAverageByCategory(YEAR, 2027, 1, 6, null);
    expect(monthsWithData).toBe(4);
    expect(averages.get('food')).toBe(900);
  });
  it('the runway', () => {
    const accounts = [{ type: 'checking', currency: 'AED', balance: 9000, balance_aed: 9000, is_shared: true, archived_at: null }];
    expect(runwaySummary(YEAR, accounts, null, NOW)).toMatchObject({ months: 10, monthsOfHistory: 4 });
  });
});
