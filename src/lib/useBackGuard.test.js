import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useBackGuard } from './useBackGuard';

// jsdom answers history.back() with popstate in a task of its own.
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('useBackGuard', () => {
  it('does what follows at once when nothing is guarded', () => {
    const { result } = renderHook(() => useBackGuard({ dirty: false, onBack: vi.fn() }));
    const then = vi.fn(() => 'done');
    result.current.release(then);
    expect(then).toHaveBeenCalledOnce();
  });

  it('takes its own entry away first, then does what follows, and stays off', async () => {
    await act(settle);
    window.history.pushState(null, '');
    const onBack = vi.fn();
    const { result, rerender } = renderHook(({ dirty }) => useBackGuard({ dirty, onBack }), { initialProps: { dirty: true } });
    expect(window.history.state?.rokdaBackGuard).toBe(true);
    const then = vi.fn();
    await act(async () => {
      result.current.release(then);
      expect(then).not.toHaveBeenCalled();
      await settle();
    });
    expect(then).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();
    rerender({ dirty: true });
    expect(window.history.state?.rokdaBackGuard).toBeUndefined();
  });

  it('puts the guard back after a step that stays in the editor', async () => {
    await act(settle);
    window.history.pushState(null, '');
    const { result, rerender } = renderHook(({ dirty }) => useBackGuard({ dirty, onBack: vi.fn() }), { initialProps: { dirty: true } });
    await act(async () => {
      result.current.release(() => {}, { leaving: false });
      await settle();
    });
    rerender({ dirty: true });
    expect(window.history.state?.rokdaBackGuard).toBe(true);
  });
});
