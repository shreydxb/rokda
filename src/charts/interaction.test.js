import { describe, it, expect, vi } from 'vitest';
import { handleKey } from './interaction';

const press = (key, activeIndex, count, restIndex) => {
  const onActiveChange = vi.fn();
  handleKey({ key, preventDefault() {} }, activeIndex, count, onActiveChange, restIndex);
  return onActiveChange.mock.calls[0]?.[0];
};

describe('handleKey', () => {
  it('steps from the last point when nothing is picked', () => {
    expect(press('ArrowLeft', null, 24)).toBe(22);
  });

  // SHR-387: Dividends' By month runs a year past today; the keys start there.
  it('steps from where the chart rests when that is not its last point', () => {
    expect(press('ArrowRight', null, 24, 11)).toBe(12);
    expect(press('ArrowLeft', null, 24, 11)).toBe(10);
  });

  it('ignores a resting point outside the chart, and one already picked wins', () => {
    expect(press('ArrowLeft', null, 24, -1)).toBe(22);
    expect(press('ArrowLeft', 5, 24, 11)).toBe(4);
  });
});
