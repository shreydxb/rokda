import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSourceStore, viewOf } from './sourceStore';

// The household's records, held once for every page (docs/decisions.md,
// "Pages share what they have read").
const HH = 'hh';
const EMPTY = { accounts: [], transactions: [], loading: false, errors: {}, loadedAt: null };
let answers;
let runs;
const source = (key, tables = [key]) => ({
  key,
  tables,
  run: () => {
    runs.push(key);
    const answer = answers[key];
    return typeof answer === 'function' ? answer() : Promise.resolve(answer);
  },
});
const accounts = source('accounts');
const transactions = source('transactions', ['transactions', 'categories']);
const ok = (data) => ({ data, error: null });

beforeEach(() => {
  runs = [];
  answers = { accounts: ok([{ id: 'a' }]), transactions: ok([{ id: 't' }]) };
});
afterEach(() => vi.useRealTimers());

describe('a page and the shared records', () => {
  it('waits for everything it asked for, then opens at once on what another page read', async () => {
    const store = createSourceStore();
    const first = viewOf(store, HH, [accounts, transactions], EMPTY);
    expect(first().loading).toBe(true);
    await store.ensure(HH, [accounts, transactions]);
    expect(first()).toMatchObject({ loading: false, accounts: [{ id: 'a' }], transactions: [{ id: 't' }], loaded: { accounts: true, transactions: true } });

    const second = viewOf(store, HH, [accounts], EMPTY);
    expect(second().loading).toBe(false);
    await store.ensure(HH, [accounts]);
    expect(runs).toEqual(['accounts', 'transactions']);
  });

  it('shows nothing of one household to another', async () => {
    const store = createSourceStore();
    await store.ensure(HH, [accounts]);
    expect(viewOf(store, 'other', [accounts], EMPTY)()).toMatchObject({ loading: true, accounts: [] });
  });

  it('is not drawn again when a record it does not show is read, or the same rows come back', async () => {
    const store = createSourceStore();
    await store.ensure(HH, [accounts]);
    const view = viewOf(store, HH, [accounts], EMPTY);
    const before = view();
    await store.read(HH, [transactions]);
    expect(view()).toBe(before);
    answers.accounts = ok([{ id: 'a' }]);
    await store.read(HH, [accounts]);
    expect(view().accounts).toBe(before.accounts);
    answers.accounts = ok([{ id: 'b' }]);
    await store.read(HH, [accounts]);
    expect(view().accounts).toEqual([{ id: 'b' }]);
  });

  it('keeps what it had when a read fails or throws, and names it', async () => {
    const store = createSourceStore();
    await store.ensure(HH, [accounts, transactions]);
    answers.accounts = { data: null, error: { message: 'network' } };
    answers.transactions = () => Promise.reject(new Error('gone'));
    await store.read(HH, [accounts, transactions]);
    const state = viewOf(store, HH, [accounts, transactions], EMPTY)();
    expect(state.accounts).toEqual([{ id: 'a' }]);
    expect(Object.keys(state.errors)).toEqual(['accounts', 'transactions']);
    expect(state.loading).toBe(false);
    expect(state.refreshing).toBe(false);
  });

  it('does not take a source that never loaded for an empty one', async () => {
    const store = createSourceStore();
    answers.accounts = { data: null, error: { message: 'network' } };
    await store.ensure(HH, [accounts]);
    expect(viewOf(store, HH, [accounts], EMPTY)()).toMatchObject({ loading: false, accounts: [], loaded: {}, loadedAt: null });
  });

  it('lets only the newest read land', async () => {
    const store = createSourceStore();
    let slow;
    answers.accounts = () => new Promise((resolve) => (slow = resolve));
    const old = store.read(HH, [accounts]);
    answers.accounts = ok([{ id: 'new' }]);
    await store.read(HH, [accounts]);
    slow(ok([{ id: 'old' }]));
    await old;
    const state = viewOf(store, HH, [accounts], EMPTY)();
    expect(state.accounts).toEqual([{ id: 'new' }]);
    expect(state.refreshing).toBe(false);
  });
});

describe('what is read again', () => {
  it('reads only what rests on a table that changed', async () => {
    const store = createSourceStore();
    await store.ensure(HH, [accounts, transactions]);
    runs = [];
    await store.changed(HH, ['categories']);
    expect(runs).toEqual(['transactions']);
    await store.changed(HH, ['goals']);
    expect(runs).toEqual(['transactions']);
  });

  it('reads what is missing or old, and leaves what is on its way', async () => {
    vi.useFakeTimers();
    const store = createSourceStore();
    let land;
    answers.accounts = () => new Promise((resolve) => (land = resolve));
    const first = store.ensure(HH, [accounts]);
    store.ensure(HH, [accounts], 1000);
    expect(runs).toEqual(['accounts']);
    land(ok([]));
    await first;
    vi.advanceTimersByTime(900);
    store.ensure(HH, [accounts], 1000);
    expect(runs).toHaveLength(1);
    vi.advanceTimersByTime(200);
    store.ensure(HH, [accounts], 1000);
    expect(runs).toHaveLength(2);
  });

  it('after a save, reads the rest of what is held but not what was just asked for', async () => {
    vi.useFakeTimers();
    const store = createSourceStore();
    await store.ensure(HH, [accounts, transactions]);
    vi.advanceTimersByTime(5000);
    const since = Date.now();
    await store.read(HH, [accounts]);
    runs = [];
    await store.refresh(HH, since);
    expect(runs).toEqual(['transactions']);
  });
});
