import { describe, expect, it } from 'vitest';
import { classColour, mapGroups, movers, tileColour } from './holdingsMap';

const h = (id, asset_class, value_aed, day_change_pct, invested_value_aed, x = {}) => ({ id, name: id, asset_class, value_aed, day_change_pct, invested_value_aed, priced_at: '2026-10-10', quantity: 1, currency: 'AED', is_shared: true, ...x });
const HELD = [
  h('US', 'us_equity', 1020, 2, 800),
  h('INTL', 'intl_equity', 500, null, 500),
  h('BANK', 'india_equity', 950, -5, 1000),
  h('GOLD', 'commodity', 300, 0, 200),
  h('NEW', 'us_equity', 0, null, 100, { priced_at: null }),
];

describe('mapGroups', () => {
  it('groups the holdings by where they are, biggest group first, with each one’s moves', () => {
    const groups = mapGroups(HELD);
    expect(groups.map((g) => [g.label, g.value])).toEqual([['World shares', 1520], ['India shares and funds', 950], ['Gold and commodities', 300]]);
    const us = groups[0].tiles[0];
    expect(us).toMatchObject({ id: 'US', value: 1020, today: 0.02 });
    // 1,020 after rising 2% was 1,000.
    expect(us.todayAed).toBeCloseTo(20, 6);
    expect(us.gain).toBeCloseTo(0.275, 6);
    expect(us.gainAed).toBe(220);
    expect(groups[0].tiles[1].today).toBeNull();
  });
  it('leaves out one not valued yet, and a move left behind by a failed refresh', () => {
    const groups = mapGroups([h('OLD', 'us_equity', 100, 3, 90, { price_provider: 'x', price_fetch_error: 'no' }), HELD[4]]);
    expect(groups[0].tiles).toHaveLength(1);
    expect(groups[0].tiles[0].today).toBeNull();
  });
  it('counts one person’s share', () => {
    expect(mapGroups(HELD, 'me')[0].value).toBe(760);
  });
});

describe('movers', () => {
  const groups = mapGroups(HELD);
  it('names what helped most and what held it back, by dirhams', () => {
    expect(movers(groups, 'today')).toEqual({ up: [expect.objectContaining({ id: 'US' })], down: [expect.objectContaining({ id: 'BANK' })] });
    expect(movers(groups, 'gain').up.map((t) => t.id)).toEqual(['US', 'GOLD']);
  });
});

describe('tileColour', () => {
  it('is green up, red down, stronger for more, full at the scale and grey with no figure', () => {
    expect(tileColour(0.03, 0.03)).toBe('color-mix(in oklab, var(--map-up) 100%, var(--map-mid))');
    expect(tileColour(0.3, 0.03)).toBe('color-mix(in oklab, var(--map-up) 100%, var(--map-mid))');
    expect(tileColour(-0.015, 0.03)).toMatch(/var\(--map-down\) 5\d%/);
    expect(tileColour(0, 0.03)).toBe('var(--map-mid)');
    expect(tileColour(null, 0.03)).toBe('var(--map-mid)');
  });
});

describe('classColour', () => {
  it('gives two classes of one place two shades of its colour', () => {
    expect(classColour('us_equity')).toBe('var(--k1)');
    expect(classColour('intl_equity')).toMatch(/var\(--k1\)/);
    expect(classColour('intl_equity')).not.toBe(classColour('us_equity'));
  });
});
