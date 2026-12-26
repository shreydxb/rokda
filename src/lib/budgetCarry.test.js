import { describe, expect, it } from 'vitest';
import { budgetToCarry } from './budgetCarry';

const b = (category_id, year, month, amount, over = {}) => ({ id: `${category_id}${year}${month}`, household_id: 'hh', category_id, year, month, amount, alerts_enabled: true, ...over });
const CATS = [{ id: 'food' }, { id: 'rent' }, { id: 'old', archived: true }];
const DEC = [b('food', 2026, 12, '900', { alerts_enabled: false }), b('rent', 2026, 12, 5000), b('old', 2026, 12, 10), b('food', 2026, 11, 700)];

describe('budgetToCarry', () => {
  it('brings the latest month’s lines into the new year, all of it', () => {
    const c = budgetToCarry({ budgets: DEC, categories: CATS, year: 2027, month: 1 });
    expect(c).toMatchObject({ fromLabel: 'December', until: 2027, lines: 2 });
    expect(c.rows).toHaveLength(24);
    expect(c.rows[0]).toEqual({ household_id: 'hh', category_id: 'food', year: 2027, month: 1, amount: 900, alerts_enabled: false });
    expect(new Set(c.rows.map((r) => r.month)).size).toBe(12);
  });
  it('leaves a later month’s own budget alone, and an archived category behind', () => {
    const c = budgetToCarry({ budgets: [...DEC, b('rent', 2027, 3, 6000)], categories: CATS, year: 2027, month: 1 });
    expect(c.rows.some((r) => r.category_id === 'rent' && r.month === 3)).toBe(false);
    expect(c.rows.some((r) => r.category_id === 'old')).toBe(false);
    expect(c.rows).toHaveLength(23);
  });
  it('offers nothing to a month with a budget, or with none before it', () => {
    expect(budgetToCarry({ budgets: DEC, categories: CATS, year: 2026, month: 12 })).toBeNull();
    expect(budgetToCarry({ budgets: DEC, categories: CATS, year: 2026, month: 10 })).toBeNull();
    expect(budgetToCarry({ budgets: [], categories: CATS, year: 2027, month: 1 })).toBeNull();
  });
});
