import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

let answer;
const reads = [];
vi.mock('../lib/supabaseClient', () => {
  const chain = { select: () => chain, eq: () => chain, order: () => chain, range: () => Promise.resolve(answer) };
  return {
    supabase: {
      from: (table) => {
        reads.push(table);
        return chain;
      },
    },
  };
});

const { useInboxCount } = await import('./useInboxCount');
const { SourcesContext, useSources } = await import('../lib/useSources');
const { createSourceStore } = await import('../lib/sourceStore');
const { OVERVIEW_SOURCES } = await import('../screens/useOverviewData');

const item = (id, status = 'pending') => ({ id, status });
beforeEach(() => {
  reads.length = 0;
  answer = { data: [item('a'), item('b'), item('c', 'approved')], error: null };
});

// The sidebar's Inbox count (review N1), from the records the Inbox shows.
describe('useInboxCount', () => {
  it('counts what waits, reading the Inbox once', async () => {
    const { result } = renderHook(() => useInboxCount('hh'));
    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBe(2));
    expect(reads).toEqual(['intake']);
  });

  it('asks nothing before there is a household', () => {
    const { result } = renderHook(() => useInboxCount(null));
    expect(result.current).toBe(0);
    expect(reads).toEqual([]);
  });

  it('follows an approval on the page, and keeps the last count when a read fails', async () => {
    const value = { store: createSourceStore(), live: false };
    const wrapper = ({ children }) => <SourcesContext.Provider value={value}>{children}</SourcesContext.Provider>;
    const inbox = OVERVIEW_SOURCES.filter((source) => source.key === 'intake');
    const empty = { intake: [] };
    const { result } = renderHook(() => ({ count: useInboxCount('hh'), page: useSources('hh', inbox, empty) }), { wrapper });
    await waitFor(() => expect(result.current.count).toBe(2));
    expect(reads).toEqual(['intake']);
    answer = { data: [item('a'), item('b', 'approved'), item('c', 'approved')], error: null };
    await act(() => result.current.page.reload());
    expect(result.current.count).toBe(1);
    answer = { data: null, error: { message: 'network' } };
    await act(() => result.current.page.reload());
    expect(result.current.count).toBe(1);
  });
});
