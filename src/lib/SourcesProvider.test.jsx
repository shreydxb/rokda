import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

const line = vi.hoisted(() => ({ topic: null, options: null, heard: null, status: null, removed: 0 }));
const home = vi.hoisted(() => ({ household: { id: 'hh' }, reload: vi.fn() }));
vi.mock('./useHousehold', () => ({ useHousehold: () => home }));
vi.mock('./supabaseClient', () => {
  const channel = {
    on: (type, filter, heard) => {
      line.heard = (table) => heard({ event: filter.event, payload: { table } });
      return channel;
    },
    subscribe: (status) => {
      line.status = status;
      return channel;
    },
  };
  return {
    supabase: {
      channel: (topic, options) => {
        line.topic = topic;
        line.options = options;
        return channel;
      },
      removeChannel: () => (line.removed += 1),
      from: () => ({}),
    },
  };
});

const { default: SourcesProvider } = await import('./SourcesProvider');
const { useSources, useLive } = await import('./useSources');
const { OVERVIEW_SOURCES } = await import('../screens/useOverviewData');
const { PLANNING_SOURCES } = await import('../screens/usePlanningData');

let runs;
let shops;
const transactions = {
  key: 'transactions',
  tables: ['transactions'],
  run: () => {
    runs.push('transactions');
    return Promise.resolve({ data: shops, error: null });
  },
};
const goals = {
  key: 'goals',
  tables: ['goals'],
  run: () => {
    runs.push('goals');
    return Promise.resolve({ data: [], error: null });
  },
};
const PAGE = [transactions];
const ALL = [transactions, goals];
const EMPTY = { transactions: [] };

function Page() {
  const { loading, transactions: rows } = useSources('hh', PAGE, EMPTY);
  return <p data-testid="page">{`${useLive() ? 'live ' : ''}${loading ? 'loading' : rows.join(', ')}`}</p>;
}
const shown = () => screen.getByTestId('page').textContent;
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const look = (state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('SourcesProvider', () => {
  let quiet;
  beforeEach(() => {
    vi.useFakeTimers();
    runs = [];
    shops = ['Grocer'];
    line.removed = 0;
    home.reload.mockClear();
    quiet = vi.fn();
    look('visible');
  });
  afterEach(() => vi.useRealTimers());

  async function open() {
    const view = render(
      <SourcesProvider sources={ALL} onQuiet={quiet}>
        <Page />
      </SourcesProvider>,
    );
    await wait(100);
    return view;
  }

  it('reads the open page first, then once what the others need', async () => {
    await open();
    expect(shown()).toBe('Grocer');
    await wait(1000);
    expect(runs).toEqual(['transactions', 'goals']);
    expect(quiet).toHaveBeenCalledTimes(1);
  });

  it("listens on the household's private channel, and stops on leaving", async () => {
    const view = await open();
    expect(line.topic).toBe('household:hh');
    expect(line.options).toEqual({ config: { private: true } });
    view.unmount();
    expect(line.removed).toBe(1);
  });

  it('shows a change made elsewhere within moments, reading only that table and once for several', async () => {
    await open();
    await act(async () => line.status('SUBSCRIBED'));
    expect(shown()).toBe('live Grocer');
    runs = [];
    shops = ['Grocer', 'Taxi'];
    line.heard('transactions');
    line.heard('transactions');
    await wait(400);
    expect(shown()).toBe('live Grocer, Taxi');
    expect(runs).toEqual(['transactions']);
  });

  it('follows a job that writes record after record at a pace', async () => {
    await open();
    runs = [];
    for (let i = 0; i < 40; i++) {
      line.heard('transactions');
      await wait(100);
    }
    expect(runs.length).toBeLessThanOrEqual(3);
    shops = ['Last one'];
    await wait(2000);
    expect(shown()).toBe('Last one');
  });

  it('waits for the tab to be looked at', async () => {
    await open();
    runs = [];
    look('hidden');
    line.heard('transactions');
    await wait(1000);
    expect(runs).toEqual([]);
    await act(async () => look('visible'));
    expect(runs).toContain('transactions');
  });

  it('reads everything again when the line comes back, and says when it is down', async () => {
    await open();
    await act(async () => line.status('SUBSCRIBED'));
    await act(async () => line.status('CHANNEL_ERROR'));
    expect(shown()).toBe('Grocer');
    await wait(1000);
    runs = [];
    await act(async () => line.status('SUBSCRIBED'));
    expect(runs.sort()).toEqual(['goals', 'transactions']);
  });

  it('looks the household up again when it or its people change', async () => {
    await open();
    line.heard('transactions');
    await wait(400);
    expect(home.reload).not.toHaveBeenCalled();
    line.heard('household_members');
    await wait(2000);
    expect(home.reload).toHaveBeenCalledTimes(1);
  });
});

// A table the app reads that announced nothing would stay old on an open page
// until the next refresh, and one announced to nobody would be noise.
describe('what is announced and what is read', () => {
  const dir = join(process.cwd(), 'supabase/migrations');
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const list = sql.match(/foreach t in array array\[([^\]]*)\] loop\s+execute format\('create trigger announce_change/)[1];
  const announced = [...list.matchAll(/'(\w+)'/g)].map((m) => m[1]);
  const read = new Set([...OVERVIEW_SOURCES, ...PLANNING_SOURCES].flatMap((source) => source.tables ?? [`${source.key} names no table`]));

  it('matches', () => {
    expect([...read].filter((table) => !announced.includes(table))).toEqual([]);
    // Read with the household itself (lib/useHousehold.js).
    expect(announced.filter((table) => !read.has(table))).toEqual(['household_members']);
  });
});
