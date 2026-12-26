import { describe, expect, it } from 'vitest';
import { treemap } from './treemap';

const area = (r) => r.w * r.h;
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

describe('treemap', () => {
  const items = [400, 250, 130, 90, 60, 40, 20, 10].map((value, i) => ({ id: i, value }));
  const box = { x: 10, y: 20, w: 800, h: 400 };
  const tiles = treemap(items, box);

  it('gives each item its share of the box, biggest first', () => {
    expect(tiles.map((t) => t.item.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const t of tiles) expect(area(t)).toBeCloseTo((t.item.value / 1000) * 800 * 400, 3);
  });
  it('fills the box with nothing over anything else', () => {
    expect(tiles.reduce((s, t) => s + area(t), 0)).toBeCloseTo(320000, 3);
    for (const [i, a] of tiles.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(a.x + a.w).toBeLessThanOrEqual(810 + 1e-6);
      expect(a.y + a.h).toBeLessThanOrEqual(420 + 1e-6);
      for (const b of tiles.slice(i + 1)) expect(overlap(a, b)).toBeLessThan(1e-3);
    }
  });
  it('keeps tiles near square, so a name fits', () => {
    for (const t of tiles) expect(Math.max(t.w / t.h, t.h / t.w)).toBeLessThan(4);
  });
  it('leaves out what is worth nothing, and has nothing to draw in no space', () => {
    expect(treemap([{ value: 0 }, { value: -5 }, { value: 3 }], box)).toHaveLength(1);
    expect(treemap(items, { x: 0, y: 0, w: 0, h: 400 })).toEqual([]);
    expect(treemap([], box)).toEqual([]);
  });
});
