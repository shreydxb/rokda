import { describe, it, expect, vi, beforeEach } from 'vitest';

// The database as the editor's save sees it: each call recorded, and a plain
// insert answered as PostgREST answers one with no select, with no data.
// `failWith` is the error a failing step gives, when it isn't a refusal.
const calls = vi.hoisted(() => ({ list: [], fail: null, failWith: null }));
vi.mock('../../lib/supabaseClient', () => {
  const answer = (step, data) => Promise.resolve(calls.fail === step ? { data: null, error: calls.failWith ?? { message: `${step} refused` } } : { data, error: null });
  return {
    supabase: {
      rpc: (name, args) => {
        // The record's write, with what the edit gives up, is one call.
        if (name === 'update_transaction') {
          const { p_id, p_row, p_unlink_id, p_unsplit } = args;
          calls.list.push(['update transactions', p_row, p_id, ...(p_unlink_id || p_unsplit ? [{ unlink: p_unlink_id, unsplit: p_unsplit }] : [])]);
          return answer('update transactions', null);
        }
        calls.list.push([name, args]);
        return answer(name, null);
      },
      from: (table) => ({
        insert: (row) => {
          calls.list.push([`insert ${table}`, row]);
          return answer(`insert ${table}`, null);
        },
      }),
    },
  };
});

import { saveTransaction } from './saveTransaction';

const PAYLOAD = { household_id: 'h1', account_id: 'bank', category_id: 'food', amount: -100, kind: 'expense' };
const step = (over) => ({ tx: null, newId: 'draft-1', householdId: 'h1', payload: PAYLOAD, lines: null, amountAed: 100, unlinkId: null, unsplit: false, linkTo: null, keptAlongside: null, edits: [], ...over });
const memory = () => ({ saved: false, stepsDone: new Set() });

beforeEach(() => {
  calls.list.length = 0;
  calls.fail = null;
  calls.failWith = null;
});

describe('saveTransaction', () => {
  it('inserts a plain new record once, under the id its editor gave it, reading nothing back', async () => {
    expect(await saveTransaction(step(), memory())).toEqual({});
    expect(calls.list).toEqual([['insert transactions', { ...PAYLOAD, id: 'draft-1' }]]);
  });

  // SHR-431: the first save went through but its answer was lost, so the
  // editor stayed open. Saving again sends the same id, which the database
  // refuses to insert twice: that refusal means the record is there, so the
  // form as it now stands is written to it instead.
  it('a save sent again after its answer was lost writes to the first record, not a second', async () => {
    const mem = memory();
    calls.fail = 'insert transactions';
    calls.failWith = { message: 'TypeError: Failed to fetch' };
    expect((await saveTransaction(step(), mem)).error).toBe('TypeError: Failed to fetch');
    expect(mem.saved).toBe(false);
    calls.list.length = 0;
    calls.failWith = { code: '23505', message: 'duplicate key value violates unique constraint "transactions_pkey"' };
    const changed = { ...PAYLOAD, amount: -120 };
    expect(await saveTransaction(step({ payload: changed }), mem)).toEqual({});
    expect(calls.list).toEqual([
      ['insert transactions', { ...changed, id: 'draft-1' }],
      ['update transactions', changed, 'draft-1'],
    ]);
    expect(mem.saved).toBe(true);
  });

  // The database fills a new record's months covered, left blank, from a
  // bill's schedule when it is inserted (transactions_fill_covers_months);
  // writing the form again must not blank them. Months chosen are written.
  it('a rewrite of a new record keeps the months covered the insert filled in', async () => {
    const mem = { saved: true, stepsDone: new Set() };
    expect(await saveTransaction(step({ payload: { ...PAYLOAD, covers_months: null } }), mem)).toEqual({});
    expect(calls.list).toEqual([['update transactions', PAYLOAD, 'draft-1']]);
    calls.list.length = 0;
    expect(await saveTransaction(step({ payload: { ...PAYLOAD, covers_months: 3 } }), mem)).toEqual({});
    expect(calls.list).toEqual([['update transactions', { ...PAYLOAD, covers_months: 3 }, 'draft-1']]);
    // Sent once, then blanked: what the form now shows is written.
    calls.list.length = 0;
    expect(await saveTransaction(step({ payload: { ...PAYLOAD, covers_months: null } }), mem)).toEqual({});
    expect(calls.list).toEqual([['update transactions', { ...PAYLOAD, covers_months: null }, 'draft-1']]);
  });

  // Months sent with a try that saved nothing don't count: the insert that
  // went through had them blank, so the bill's schedule filled them.
  it('keeps the filled months when only a try that saved nothing sent a number', async () => {
    const mem = memory();
    const lines = [{ category_id: 'food', amount: 60 }, { category_id: 'fun', amount: 40 }];
    calls.fail = 'insert transactions';
    expect((await saveTransaction(step({ payload: { ...PAYLOAD, covers_months: 3 } }), mem)).error).toBe('insert transactions refused');
    calls.fail = 'split_transaction';
    expect((await saveTransaction(step({ payload: { ...PAYLOAD, covers_months: null }, lines }), mem)).error).toMatch(/^Saved, but not split/);
    calls.list.length = 0;
    calls.fail = null;
    expect(await saveTransaction(step({ payload: { ...PAYLOAD, covers_months: null }, lines }), mem)).toEqual({});
    expect(calls.list[0]).toEqual(['update transactions', PAYLOAD, 'draft-1']);
  });

  it('an edit of a saved record that blanks its months covered clears them', async () => {
    expect(await saveTransaction(step({ tx: { id: 't1' }, payload: { ...PAYLOAD, covers_months: null } }), memory())).toEqual({});
    expect(calls.list).toEqual([['update transactions', { ...PAYLOAD, covers_months: null }, 't1']]);
  });

  it('still refuses a new record the database refused for another reason', async () => {
    calls.fail = 'insert transactions';
    calls.failWith = { code: '42501', message: 'new row violates row-level security policy for table "transactions"' };
    const mem = memory();
    expect((await saveTransaction(step(), mem)).error).toMatch(/row-level security/);
    expect(calls.list.map((c) => c[0])).toEqual(['insert transactions']);
    expect(mem.saved).toBe(false);
  });

  it('saves a new split record, then its lines', async () => {
    const lines = [{ category_id: 'food', amount: 60 }, { category_id: 'fun', amount: 40 }];
    expect(await saveTransaction(step({ lines }), memory())).toEqual({});
    expect(calls.list.map((c) => c[0])).toEqual(['insert transactions', 'split_transaction']);
    expect(calls.list[1][1]).toEqual({ p_transaction_id: 'draft-1', p_lines: lines, p_amount: 100 });
  });

  it('writes a retried new record to the one already saved, and links a refund only once', async () => {
    const mem = memory();
    calls.fail = 'insert transaction_links';
    const refund = step({ payload: { ...PAYLOAD, kind: 'refund', amount: 100 }, linkTo: 'purchase-1', keptAlongside: { id: 'other' } });
    expect((await saveTransaction(refund, mem)).error).toMatch(/^Saved, but "both are real" wasn't remembered/);
    expect(mem).toEqual({ saved: true, coversSent: false, stepsDone: new Set(['link']) });
    calls.list.length = 0;
    calls.fail = null;
    expect(await saveTransaction(refund, mem)).toEqual({});
    expect(calls.list.map((c) => c[0])).toEqual(['update transactions', 'insert transaction_links']);
    expect(calls.list[0][2]).toBe('draft-1');
  });

  // SHR-434: removing the refund's link or the split goes with the record's
  // write, in one call, so a refused write leaves both for the next try.
  it('unlinks and unsplits with the record, in one write, and records the history last', async () => {
    const tx = { id: 't1' };
    const edits = [{ field: 'kind', old_value: 'Refund', new_value: 'Income' }];
    expect(await saveTransaction(step({ tx, unlinkId: 'link-1', unsplit: true, edits }), memory())).toEqual({});
    expect(calls.list.map((c) => c[0])).toEqual(['update transactions', 'insert transaction_edits']);
    expect(calls.list[0]).toEqual(['update transactions', PAYLOAD, 't1', { unlink: 'link-1', unsplit: true }]);
  });

  it('sends the link and the split again with a retry after the write was refused', async () => {
    const tx = { id: 't1' };
    calls.fail = 'update transactions';
    expect(await saveTransaction(step({ tx, unlinkId: 'link-1', unsplit: true }), memory())).toEqual({ error: 'update transactions refused' });
    calls.fail = null;
    calls.list.length = 0;
    expect(await saveTransaction(step({ tx, unlinkId: 'link-1', unsplit: true }), memory())).toEqual({});
    expect(calls.list).toEqual([['update transactions', PAYLOAD, 't1', { unlink: 'link-1', unsplit: true }]]);
  });

  it('says a record deleted elsewhere was not saved', async () => {
    calls.fail = 'update transactions';
    calls.failWith = { code: 'P0002', message: 'transaction t1 not found' };
    expect((await saveTransaction(step({ tx: { id: 't1' } }), memory())).error).toMatch(/^This record wasn't saved: it may have been deleted or changed elsewhere/);
  });

  it('says when only the history failed', async () => {
    const tx = { id: 't1' };
    calls.fail = 'insert transaction_edits';
    expect(await saveTransaction(step({ tx, edits: [{ field: 'note', old_value: 'a', new_value: 'b' }] }), memory())).toEqual({ historyError: 'insert transaction_edits refused' });
  });
});
