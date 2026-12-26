import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/dom';
import { act, useState } from 'react';
import { renderScreen } from '../../test/renderScreen';

const calls = [];
const stored = { rules: [] };
// What each request for a receipt photo's link answers, in order.
const links = [];
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    storage: {
      from: () => ({
        createSignedUrl: (path) => {
          calls.push({ kind: 'link', path });
          return links.shift()();
        },
      }),
    },
    rpc: (name, args) => {
      calls.push({ kind: 'rpc', name, args });
      return Promise.resolve({ data: { transaction_id: 'tx-1', already_approved: false }, error: null });
    },
    from: (table) => ({
      insert: (payload) => {
        calls.push({ kind: 'insert', table, payload });
        const done = Promise.resolve({ error: null });
        done.select = () => ({ single: () => Promise.resolve({ data: { id: 'rule-1' }, error: null }) });
        return done;
      },
      // The household's rules, read again just before one is added.
      select: () => ({ eq: () => ({ order: () => ({ order: () => Promise.resolve({ data: stored.rules, error: null }) }) }) }),
      update: (payload) => {
        const call = { kind: 'update', table, payload };
        const chain = {
          // The filters an update is made under, for a test to check.
          eq: (column, value) => {
            call.where = { ...call.where, [column]: value };
            return chain;
          },
          then: (resolve) => resolve({ error: null }),
        };
        calls.push(call);
        return chain;
      },
    }),
  },
}));

const { default: Inbox } = await import('./Inbox');

const MEMBERS = [{ id: 'm1', display_name: 'Partner A' }, { id: 'm2', display_name: 'Partner B' }];
const ACCOUNTS = [{ id: 'acc-1', name: 'Bank card', type: 'credit_card', archived_at: null, is_shared: true }];
const ITEM = {
  id: 'intake-1',
  household_id: 'hh',
  status: 'pending',
  source: 'manual',
  raw_text: 'Carrefour 120',
  parsed_amount: 120,
  parsed_merchant: 'Carrefour',
  parsed_category_id: null,
  parsed_date: '2026-09-05',
  confidence: 0.9,
};

// QA-11 / SHR-252: approval inserted a transaction and then separately updated
// the intake row, so a retry duplicated the transaction.
describe('QA-11: Inbox approval goes through one atomic call', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('calls approve_intake once and never inserts a transaction directly', async () => {
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[]}
        loading={false}
        data={{ intake: [ITEM], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );

    // The fixture has no parsed_account_id; with one open account there is
    // nothing to choose between, so it is filled in (the revamp, phase 4c).
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].kind).toBe('rpc');
    expect(calls[0].name).toBe('approve_intake');
    expect(calls[0].args).toMatchObject({
      p_intake_id: 'intake-1',
      p_account_id: 'acc-1',
      p_amount: 120,
      p_kind: 'expense',
      p_occurred_at: '2026-09-05',
    });
    expect(calls.some((c) => c.kind === 'insert')).toBe(false);
  });

  it('remembers "both are real" against the record it was said about, once approved', async () => {
    const earlier = { id: 'old', account_id: 'acc-1', merchant: 'Carrefour', amount: -120, kind: 'expense', occurred_at: '2026-09-04' };
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[]}
        loading={false}
        data={{ intake: [ITEM], transactions: [earlier], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );
    await act(async () => {
      screen.getByRole('button', { name: 'Both are real' }).click();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(calls.map((c) => c.kind)).toEqual(['rpc', 'insert']);
    expect(calls[1]).toEqual({ kind: 'insert', table: 'transaction_links', payload: { household_id: 'hh', kind: 'duplicate_confirmed', from_transaction_id: 'old', to_transaction_id: 'tx-1' } });
  });

  it('lets the reviewer say it is income rather than forcing an expense', async () => {
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[]}
        loading={false}
        data={{ intake: [ITEM], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );
    await act(async () => {
      screen.getByRole('button', { name: 'Income' }).click();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Partner B' }).click();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });

    expect(calls[0].args.p_kind).toBe('income');
    expect(calls[0].args.p_is_shared).toBe(false);
    expect(calls[0].args.p_owner_member_id).toBe('m2');
  });

  // SHR-282: Telegram's own parser can classify a message as income/refund
  // now, and that classification must not be silently discarded the moment
  // a human opens the review form -- the whole point is to save the reviewer
  // from having to notice and re-select something the parser already knew.
  it('pre-fills the kind selector from the parser\'s own classification instead of always starting at Expense', async () => {
    const parsedAsIncome = { ...ITEM, parsed_kind: 'income' };
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[]}
        loading={false}
        data={{ intake: [parsedAsIncome], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );
    // No click on "Income" here -- it should already be the active choice.
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });

    expect(calls[0].args.p_kind).toBe('income');
  });
});

// SHR-310: a bank SMS with no date is dated the day it was sent to the bot.
// The Inbox must say so, and must not approve it as read.
describe('SHR-310: a guessed date is checked before approval', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  const GUESSED = { ...ITEM, parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', date_guessed: true, confidence: 1 };
  const renderGuessed = () =>
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[{ id: 'cat-1', name: 'Groceries', kind: 'expense' }]}
        loading={false}
        data={{ intake: [GUESSED], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );

  it('flags the date as not in the message', () => {
    renderGuessed();
    expect(screen.getByText('Not in the message: the day it was sent.')).toBeTruthy();
    expect(screen.getByText('Check the marked fields')).toBeTruthy();
  });

  it('approves nothing until the guessed date is set or ticked', async () => {
    renderGuessed();
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(calls.filter((c) => c.kind === 'rpc')).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toMatch(/had no date/);
  });

  it('marks each undated entry in the queue and counts them', () => {
    renderGuessed();
    const row = document.querySelector('.ib-row-btn');
    expect(row.textContent).toMatch(/No date/);
    expect(screen.getByText('0 read cleanly · 1 with no date')).toBeTruthy();
  });

  it('approves with the date picked in the editor, marked as confirmed', async () => {
    renderGuessed();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-09-01' } });
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    const rpc = calls.filter((c) => c.kind === 'rpc');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].args).toMatchObject({ p_intake_id: 'intake-1', p_occurred_at: '2026-09-01', p_date_confirmed: true });
  });

  it('keeps the date shown only once it is ticked as the day it was paid', async () => {
    renderGuessed();
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(calls.filter((c) => c.kind === 'rpc')).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toMatch(/had no date/);

    await act(async () => {
      screen.getByLabelText('Paid on this day').click();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    const rpc = calls.filter((c) => c.kind === 'rpc');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].args).toMatchObject({ p_occurred_at: '2026-09-05', p_date_confirmed: true });
  });

  // The database checks its own copy of the entry. A dated entry approved
  // from the editor with its date untouched says nothing was confirmed, so a
  // correction that made the date a guess since this screen loaded still
  // stops the approval there.
  it('does not claim a confirmation for a dated entry nobody re-dated', async () => {
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[]}
        loading={false}
        data={{ intake: [ITEM], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );
    expect(screen.queryByText(/with no date/)).toBeNull();
    expect(screen.queryByLabelText('Paid on this day')).toBeNull();
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    const rpc = calls.filter((c) => c.kind === 'rpc');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].args).toMatchObject({ p_occurred_at: '2026-09-05', p_date_confirmed: false });
  });

  it('leaves undated entries out of bulk approval', async () => {
    const CONFIDENT = { ...ITEM, id: 'intake-2', parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', confidence: 0.9 };
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[{ id: 'cat-1', name: 'Groceries', kind: 'expense' }]}
        loading={false}
        data={{ intake: [GUESSED, CONFIDENT], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );
    await act(async () => {
      screen.getByRole('button', { name: 'Approve 1 read cleanly' }).click();
    });
    const rpc = calls.filter((c) => c.kind === 'rpc');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].args).toMatchObject({ p_intake_id: 'intake-2', p_date_confirmed: false });
  });
});

// "Nothing to bulk-approve" was a disabled button standing in for a sentence,
// and an entry added by hand read "manual" in the queue and "via Telegram"
// under the message (layout audit, 21 Oct).
describe('Inbox: what it offers and where an entry came from', () => {
  const render = (intake) =>
    renderScreen(<Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake, categoryRules: [], reload: vi.fn() }} />);

  it('offers bulk approval only when something read cleanly, and the count says why not', () => {
    render([ITEM]);
    expect(screen.queryByRole('button', { name: /Approve \d+ read cleanly/ })).toBeNull();
    expect(screen.getByText('0 read cleanly')).toBeTruthy();
  });

  it('names an entry added by hand as that, not as its stored source or as Telegram', () => {
    render([{ ...ITEM, member_id: null }]);
    expect(screen.getByText(/^Added by hand · /)).toBeTruthy();
    expect(screen.queryByText(/via Telegram/)).toBeNull();
    expect(screen.getByText(/added by hand$/)).toBeTruthy();
    expect(screen.getByLabelText('Date').value).toBe('2026-09-05');
  });
});

// Round 2 of the outside review, E2-3: an inbox that never loaded is not an
// empty one. It read "Inbox zero", so captures waiting on review were missed.
describe('Inbox: an inbox that never loaded', () => {
  it('says it could not load instead of "Inbox zero", and offers to try again', () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    renderScreen(
      <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake: [], categoryRules: [], transactions: [], errors: { intake: 'network' }, loaded: {}, reload }} />,
    );
    expect(screen.getByText('Couldn’t load the inbox.')).toBeTruthy();
    expect(screen.queryByText('Inbox zero')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalled();
  });
});

// SHR-432: with the Inbox read but the records not, "already recorded" was
// checked against nothing, and bulk approval could record a payment twice.
describe('Inbox: the records never loaded', () => {
  const dated = { ...ITEM, id: 'clean', parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', confidence: 0.95 };
  const undated = (id, ref) => ({ ...dated, id, source: 'telegram', source_ref: ref, parsed_date: '2026-10-04', date_guessed: true, confidence: 1 });
  const render = (loaded) =>
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[{ id: 'cat-1', name: 'Groceries', kind: 'expense' }]}
        loading={false}
        data={{ intake: [dated, undated('u1', '500'), undated('u2', '500#1')], categoryRules: [], transactions: [], errors: { transactions: 'network' }, loaded, reload: vi.fn() }}
      />,
    );

  it('shows what waits, one at a time, but offers nothing in bulk and says why', () => {
    render({ intake: true });
    expect(screen.getAllByRole('button', { name: /Carrefour/ }).length).toBe(3);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /read cleanly/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /on this date/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Set aside/ })).toBeNull();
    expect(screen.getByText(/Couldn’t load transactions, so entries already recorded can’t be spotted/)).toBeTruthy();
    // Beside Approve too, which A presses without passing the note above.
    expect(screen.getByText('Couldn’t check for a record like this')).toBeTruthy();
  });

  it('offers them again once the records have loaded, even if a later read failed', () => {
    render({ intake: true, transactions: true });
    expect(screen.getByRole('button', { name: 'Approve 1 read cleanly' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve 2 on this date' })).toBeTruthy();
    expect(screen.queryByText(/already recorded can’t be spotted/)).toBeNull();
    expect(screen.queryByText('Couldn’t check for a record like this')).toBeNull();
  });
});

// Rules were offered only when a saved record was moved to another category,
// which nobody did: with 78 merchants seen three times or more, the household
// had no rule (the feature review, November 2026). The Inbox is where a
// category is chosen, so it is offered there.
describe('Inbox: remembering a merchant while approving', () => {
  const FOOD = { id: 'food', name: 'Groceries', kind: 'expense', archived: false, is_savings: false };
  const render = (rules = []) => {
    stored.rules = rules;
    renderScreen(
      <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[FOOD]} loading={false} data={{ intake: [ITEM], categoryRules: rules, transactions: [], reload: vi.fn().mockResolvedValue(undefined) }} />,
    );
    return act(async () => {});
  };
  beforeEach(() => {
    calls.length = 0;
  });

  it('offers it, unticked, once a category is chosen, and adds the rule after the approval', async () => {
    await render();
    expect(screen.queryByLabelText(/Remember this merchant/)).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'food' } });
    const tick = screen.getByLabelText(/Remember this merchant/);
    expect(tick.checked).toBe(false);
    fireEvent.click(tick);
    expect(screen.getByLabelText('Merchant pattern').value).toBe('Carrefour');
    await act(async () => {
      screen.getByRole('button', { name: 'Approve and add rule' }).click();
    });
    expect(calls.map((c) => c.kind)).toEqual(['rpc', 'insert']);
    expect(calls[1]).toEqual({ kind: 'insert', table: 'category_rules', payload: { household_id: 'hh', pattern: 'Carrefour', match_type: 'contains', category_id: 'food' } });
  });

  it('adds nothing unless it is ticked', async () => {
    await render();
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'food' } });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(calls.map((c) => c.kind)).toEqual(['rpc']);
  });

  it('is not offered for a merchant a rule already covers', async () => {
    await render([{ id: 'r1', pattern: 'carrefour', match_type: 'contains', category_id: 'food', archived: false }]);
    expect(screen.queryByLabelText(/Remember this merchant/)).toBeNull();
  });

  it('is not offered for income', async () => {
    await render();
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'food' } });
    expect(screen.getByLabelText(/Remember this merchant/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Income' }));
    expect(screen.queryByLabelText(/Remember this merchant/)).toBeNull();
  });

  // The entry is approved by then, so nothing more can be done to it here:
  // Approve and Reject go, and Done closes it (the fresh review).
  it('says when the rule could not be added, and leaves only Done on the approved entry', async () => {
    await render();
    stored.rules = [{ id: 'r9', pattern: 'carre', match_type: 'contains', category_id: 'other', archived: false }];
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'food' } });
    fireEvent.click(screen.getByLabelText(/Remember this merchant/));
    await act(async () => {
      screen.getByRole('button', { name: 'Approve and add rule' }).click();
    });
    expect(calls.map((c) => c.kind)).toEqual(['rpc']);
    expect(screen.getByText(/Approved, but the merchant rule wasn’t added: Contains “carre” already files this merchant/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('refuses a pattern that would not match the merchant, before approving anything', async () => {
    await render();
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'food' } });
    fireEvent.click(screen.getByLabelText(/Remember this merchant/));
    fireEvent.change(screen.getByLabelText('Merchant pattern'), { target: { value: 'Lulu' } });
    await act(async () => {
      screen.getByRole('button', { name: /^Approve/ }).click();
    });
    expect(calls).toEqual([]);
    // Said beside the pattern, and again by the button that was pressed.
    expect(screen.getAllByRole('alert').every((el) => /doesn’t contain “Lulu”/.test(el.textContent))).toBe(true);
  });
});

// Bank SMS pasted a week's worth at a time carry no dates, so each entry
// waited for its own: 19 of 55 approvals (the feature review, November 2026).
// One date, said once by a person, now covers the entries of one message.
describe('Inbox: one date for the undated entries of one message', () => {
  const batchItem = (id, ref, over = {}) => ({ ...ITEM, id, source: 'telegram', source_ref: ref, parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', parsed_date: '2026-10-04', date_guessed: true, confidence: 1, ...over });
  const render = (items) =>
    renderScreen(
      <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[{ id: 'cat-1', name: 'Groceries', kind: 'expense' }]} loading={false} data={{ intake: items, categoryRules: [], transactions: [], reload: vi.fn().mockResolvedValue(undefined) }} />,
    );
  beforeEach(() => {
    calls.length = 0;
  });

  it('approves them on the date given, each marked as confirmed by a person', async () => {
    render([batchItem('i1', '500'), batchItem('i2', '500#1'), batchItem('other', '501')]);
    expect(screen.getByText(/2 entries from one message, sent 4 Oct, have no date/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Paid on, for these 2 entries'), { target: { value: '2026-10-02' } });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve 2 on this date' }).click();
    });
    const rpcs = calls.filter((c) => c.kind === 'rpc');
    expect(rpcs.map((c) => [c.args.p_intake_id, c.args.p_occurred_at, c.args.p_date_confirmed])).toEqual([['i1', '2026-10-02', true], ['i2', '2026-10-02', true]]);
  });

  it('asks for the date first: nothing is approved on the day the message was sent unless that day is chosen', () => {
    render([batchItem('i1', '500'), batchItem('i2', '500#1')]);
    expect(screen.getByLabelText('Paid on, for these 2 entries').value).toBe('');
    expect(screen.getByRole('button', { name: 'Approve 2 on this date' }).disabled).toBe(true);
  });

  it('takes no day that has not come yet', () => {
    render([batchItem('i1', '500'), batchItem('i2', '500#1')]);
    fireEvent.change(screen.getByLabelText('Paid on, for these 2 entries'), { target: { value: '2999-01-01' } });
    expect(screen.getByRole('button', { name: 'Approve 2 on this date' }).disabled).toBe(true);
  });

  it('is not offered for a single undated entry', () => {
    render([batchItem('i1', '500')]);
    expect(screen.queryByText(/have no date/)).toBeNull();
  });
});

// A paste a week after the first repeated 14 entries already recorded, and
// each was rejected by hand (the feature review, November 2026).
describe('Inbox: undated entries already recorded', () => {
  const pasted = (id, ref, merchant, amount) => ({ ...ITEM, id, source: 'telegram', source_ref: ref, parsed_merchant: merchant, parsed_amount: amount, parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', parsed_date: '2026-10-04', date_guessed: true, confidence: 1 });
  const recorded = { id: 'tx-old', account_id: 'acc-1', merchant: 'CITY TAXI, DUBAI', amount: -20, occurred_at: '2026-09-27', kind: 'expense' };
  const render = (items) =>
    renderScreen(
      <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[{ id: 'cat-1', name: 'Transport', kind: 'expense' }]} loading={false} data={{ intake: items, categoryRules: [], transactions: [recorded], reload: vi.fn().mockResolvedValue(undefined) }} />,
    );
  beforeEach(() => {
    calls.length = 0;
  });

  it('marks it, names the record it repeats, and leaves it out of the batch date', () => {
    render([pasted('dup', '700', 'CITY TAXI', 20), pasted('new1', '700#1', 'Lulu', 50), pasted('new2', '700#2', 'Careem', 30)]);
    const dupRow = [...document.querySelectorAll('.ib-row-btn')].find((r) => r.textContent.includes('CITY TAXI'));
    expect(dupRow.textContent).toMatch(/Already recorded/);
    fireEvent.click(dupRow);
    expect(screen.getByText(/Looks already recorded: CITY TAXI, DUBAI, AED 20.00 on 27 Sep/)).toBeTruthy();
    expect(screen.getByText(/2 entries from one message, sent 4 Oct, have no date/)).toBeTruthy();
    expect(screen.getByText(/1 more looks already recorded and is left out/)).toBeTruthy();
  });

  it('sets them all aside at once, each only if still waiting', async () => {
    render([pasted('dup', '700', 'CITY TAXI', 20), pasted('new1', '700#1', 'Lulu', 50)]);
    await act(async () => {
      screen.getByRole('button', { name: 'Set aside 1 already recorded' }).click();
    });
    expect(calls).toEqual([{ kind: 'update', table: 'intake', payload: { status: 'rejected' }, where: { id: 'dup', status: 'pending' } }]);
  });
});


// The feature review (November 2026): a group picked where a subcategory was
// meant was half the categories changed on approval.
describe('the editor offers subcategories, not the groups they are in', () => {
  const TREE = [
    { id: 'food', name: 'Food & Dining', kind: 'expense', parent_id: null },
    { id: 'out', name: 'Eating Out', kind: 'expense', parent_id: 'food' },
    { id: 'shop', name: 'Shopping', kind: 'expense', parent_id: null },
  ];

  it('lists Food & Dining › Eating Out and Shopping, never Food & Dining alone', async () => {
    renderScreen(<Inbox members={MEMBERS} accounts={ACCOUNTS} categories={TREE} loading={false} data={{ intake: [ITEM], categoryRules: [], reload: vi.fn() }} />);
    const options = [...screen.getByRole('combobox', { name: 'Category' }).options].map((o) => o.textContent);
    expect(options).toEqual(['Uncategorised', 'Food & Dining › Eating Out', 'Shopping']);
  });
});

// The audit (November 2026): a reading below the confidence bar said "Check
// the flagged rows" when no row was flagged.
describe('a reading the bot was unsure of, with every value found', () => {
  it('says it was unsure, not that rows are flagged', () => {
    const UNSURE = { ...ITEM, parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', date_guessed: false, confidence: 0.6 };
    renderScreen(
      <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[{ id: 'cat-1', name: 'Groceries', kind: 'expense' }]} loading={false} data={{ intake: [UNSURE], categoryRules: [], reload: vi.fn() }} />,
    );
    expect(screen.queryByText('Check the flagged rows')).toBeNull();
    expect(screen.getByText('Not sure it read this right')).toBeTruthy();
  });
});

// The revamp, phase 4c (design/prototype Inbox): every field is in view, so
// nothing is approved onto an account nobody chose, and the list is worked
// from the top down.
describe('Inbox: the message beside the list', () => {
  const TWO_ACCOUNTS = [...ACCOUNTS, { id: 'acc-2', name: 'Current account', type: 'checking', archived_at: null, is_shared: true }];
  const SECOND = { ...ITEM, id: 'intake-2', parsed_merchant: 'Bakery', raw_text: 'Bakery 30', parsed_amount: 30, created_at: '2026-09-04T08:00:00Z' };
  const FIRST = { ...ITEM, created_at: '2026-09-05T08:00:00Z' };
  const render = (props = {}) =>
    renderScreen(
      <Inbox members={MEMBERS} accounts={TWO_ACCOUNTS} categories={[]} loading={false} data={{ intake: [FIRST, SECOND], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }} {...props} />,
    );
  beforeEach(() => {
    calls.length = 0;
  });

  it('asks for the account when the message named none, and approves nothing until one is chosen', async () => {
    render();
    const account = screen.getByRole('combobox', { name: 'Account' });
    expect(account.value).toBe('');
    expect(screen.getByText('Not matched: choose the account.')).toBeTruthy();
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(calls).toEqual([]);
    expect(screen.getByRole('alert').textContent).toBe('Choose the account this belongs to.');
  });

  it('moves on to the next message once one is approved', async () => {
    render();
    expect(screen.getByLabelText('Merchant').value).toBe('Carrefour');
    fireEvent.change(screen.getByRole('combobox', { name: 'Account' }), { target: { value: 'acc-2' } });
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(calls[0]).toMatchObject({ name: 'approve_intake', args: { p_account_id: 'acc-2' } });
    expect(screen.getByLabelText('Merchant').value).toBe('Bakery');
  });

  it('rejects only while it is still waiting, and moves on', async () => {
    render();
    await act(async () => {
      screen.getByRole('button', { name: 'Reject' }).click();
    });
    expect(calls).toEqual([{ kind: 'update', table: 'intake', payload: { status: 'rejected' }, where: { id: 'intake-1', status: 'pending' } }]);
    expect(screen.getByLabelText('Merchant').value).toBe('Bakery');
  });

  it('says a message read cleanly, in the list and beside what was read', () => {
    const CLEAN = { ...FIRST, parsed_account_id: 'acc-1', parsed_category_id: 'cat-1', confidence: 0.95 };
    render({ categories: [{ id: 'cat-1', name: 'Groceries', kind: 'expense' }], data: { intake: [CLEAN], categoryRules: [], reload: vi.fn() } });
    expect(screen.getAllByText('Read cleanly')).toHaveLength(2);
  });

  // A, R and the arrows work the list without the mouse (review S-inbox-7);
  // typed into a field they are just letters.
  it('approves with A, rejects with R and moves with the arrows, but not while typing', async () => {
    const CLEAN = { ...FIRST, parsed_account_id: 'acc-1' };
    render({ data: { intake: [CLEAN, { ...SECOND, parsed_account_id: 'acc-1' }], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) } });
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(screen.getByLabelText('Merchant').value).toBe('Bakery');
    fireEvent.keyDown(document.body, { key: 'ArrowUp' });
    expect(screen.getByLabelText('Merchant').value).toBe('Carrefour');
    fireEvent.keyDown(screen.getByLabelText('Merchant'), { key: 'a' });
    expect(calls).toEqual([]);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'a' });
    });
    expect(calls[0]).toMatchObject({ name: 'approve_intake', args: { p_intake_id: 'intake-1' } });
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'r' });
    });
    expect(calls[1]).toMatchObject({ kind: 'update', where: { id: 'intake-2', status: 'pending' } });
  });

  // The review of the revamp, 4c: after Approve or Reject focus fell to the
  // page, and the arrows moved the selection but not focus.
  it('puts focus on the next message after a rejection, and on the empty Inbox after the last', async () => {
    let intake = [FIRST, SECOND];
    const { rerender } = render({ data: { intake, categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) } });
    await act(async () => {
      screen.getByRole('button', { name: 'Reject' }).click();
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Bakery/, pressed: true }));
    intake = [SECOND];
    rerender(<Inbox members={MEMBERS} accounts={TWO_ACCOUNTS} categories={[]} loading={false} data={{ intake, categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }} />);
    await act(async () => {
      screen.getByRole('button', { name: 'Reject' }).click();
    });
    rerender(<Inbox members={MEMBERS} accounts={TWO_ACCOUNTS} categories={[]} loading={false} data={{ intake: [], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }} />);
    expect(document.activeElement?.textContent).toMatch(/Inbox zero/);
  });

  it('moves keyboard focus with the selection on the arrows', () => {
    render();
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Bakery/, pressed: true }));
    fireEvent.keyDown(document.body, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Carrefour/, pressed: true }));
  });

  // The review of the revamp, 4c: a read that failed after an earlier one
  // still said "Inbox zero" when that one had nothing waiting.
  it('does not say Inbox zero when the latest read failed', () => {
    render({ data: { intake: [], categoryRules: [], transactions: [], errors: { intake: 'network' }, loaded: { intake: true }, reload: vi.fn() } });
    expect(screen.queryByText('Inbox zero')).toBeNull();
    expect(screen.getByText('Couldn’t check the Inbox')).toBeTruthy();
  });
});

// The fresh review of 4c.
describe('Inbox: working the list safely', () => {
  const TWO_ACCOUNTS = [...ACCOUNTS, { id: 'acc-2', name: 'Current account', type: 'checking', archived_at: null, is_shared: true }];
  const A1 = { ...ITEM, id: 'one', parsed_merchant: 'One', parsed_account_id: 'acc-1', created_at: '2026-09-05T08:00:00Z' };
  const A2 = { ...ITEM, id: 'two', parsed_merchant: 'Two', parsed_account_id: 'acc-1', created_at: '2026-09-04T08:00:00Z' };
  const A3 = { ...ITEM, id: 'three', parsed_merchant: 'Three', parsed_account_id: 'acc-1', created_at: '2026-09-03T08:00:00Z' };
  beforeEach(() => {
    calls.length = 0;
  });

  // Holding R would have rejected one message after another, with no way
  // to bring them back.
  it('acts once for a key held down', async () => {
    renderScreen(<Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake: [A1, A2, A3], categoryRules: [], reload: vi.fn().mockResolvedValue(undefined) }} />);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'r' });
    });
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'r', repeat: true });
    });
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'r', repeat: true });
    });
    expect(calls.filter((c) => c.kind === 'update')).toHaveLength(1);
  });

  it('leaves the keys alone inside a menu or dialog over the page', async () => {
    renderScreen(
      <>
        <div role="dialog" aria-label="Account">
          <button type="button">Sign out</button>
        </div>
        <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake: [A1, A2], categoryRules: [], reload: vi.fn() }} />
      </>,
    );
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('button', { name: 'Sign out' }), { key: 'r' });
    });
    expect(calls).toEqual([]);
  });

  it("does not carry one message's error to the next", async () => {
    renderScreen(<Inbox members={MEMBERS} accounts={TWO_ACCOUNTS} categories={[]} loading={false} data={{ intake: [{ ...A1, parsed_account_id: null }, A2], categoryRules: [], reload: vi.fn() }} />);
    await act(async () => {
      screen.getByRole('button', { name: 'Approve' }).click();
    });
    expect(screen.getByRole('alert').textContent).toBe('Choose the account this belongs to.');
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(screen.getByLabelText('Merchant').value).toBe('Two');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // A newer message arriving on a refresh used to replace the one being
  // worked on, which A would then approve.
  it('keeps the message on screen when a newer one arrives', () => {
    const NEWER = { ...ITEM, id: 'newer', parsed_merchant: 'Newer', created_at: '2026-09-06T08:00:00Z' };
    // The page's own refresh: the same Inbox, given the newer list.
    function Host() {
      const [intake, setIntake] = useState([A1, A2]);
      return (
        <>
          <button type="button" onClick={() => setIntake([NEWER, A1, A2])}>
            Refresh
          </button>
          <Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake, categoryRules: [], reload: vi.fn() }} />
        </>
      );
    }
    renderScreen(<Host />);
    fireEvent.change(screen.getByLabelText('Merchant'), { target: { value: 'One, edited' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(screen.getByLabelText('Merchant').value).toBe('One, edited');
  });

  it('shows money that came in with a plus in the list', () => {
    renderScreen(<Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake: [{ ...A1, parsed_kind: 'income', parsed_amount: 500 }], categoryRules: [], reload: vi.fn() }} />);
    expect(document.querySelector('.ib-row-amt').textContent).toBe('+500');
  });

  it('marks a date or an amount that was not read', () => {
    renderScreen(<Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake: [{ ...A1, parsed_date: null, parsed_amount: null }], categoryRules: [], reload: vi.fn() }} />);
    expect(screen.getByText('Not read: today is shown.')).toBeTruthy();
    expect(screen.getByText('Not read.')).toBeTruthy();
  });

  // The audit (November 2026) and the fresh review of 4c: the chip asked to
  // check marked fields when none was marked.
  it('says the bot was unsure, not to check fields, when every field is filled', () => {
    const RULED = { ...A1, parsed_category_id: null, confidence: 0.6 };
    renderScreen(
      <Inbox
        members={MEMBERS}
        accounts={ACCOUNTS}
        categories={[{ id: 'cat-1', name: 'Groceries', kind: 'expense' }]}
        loading={false}
        data={{ intake: [{ ...RULED, parsed_account_id: null }], categoryRules: [{ id: 'r', pattern: 'One', match_type: 'contains', category_id: 'cat-1' }], reload: vi.fn() }}
      />,
    );
    expect(screen.queryByText('Check the marked fields')).toBeNull();
    expect(screen.getByText('Not sure it read this right')).toBeTruthy();
  });
});

// SHR-439: a photo whose link couldn't be fetched said "Loading photo…" for
// good, and one whose link had expired showed a broken image.
describe('A receipt photo that fails to load', () => {
  const good = (url) => () => Promise.resolve({ data: { signedUrl: url }, error: null });
  const PHOTO = { ...ITEM, photo_path: 'hh/receipt.jpg' };
  const renderPhoto = () =>
    act(async () => {
      renderScreen(<Inbox members={MEMBERS} accounts={ACCOUNTS} categories={[]} loading={false} data={{ intake: [PHOTO], categoryRules: [], reload: vi.fn() }} />);
    });
  const tryAgain = () =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });

  beforeEach(() => {
    calls.length = 0;
    links.length = 0;
  });

  it.each([
    ['is refused', () => Promise.resolve({ data: null, error: { message: 'Object not found' } })],
    ['fails outright', () => Promise.reject(new Error('Failed to fetch'))],
  ])('says so when the link %s, and Try again fetches another', async (_, failure) => {
    links.push(failure, good('https://x.test/second'));
    await renderPhoto();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load the receipt');
    expect(screen.queryByText('Loading photo…')).toBeNull();
    await tryAgain();
    expect(screen.getByAltText('Receipt').getAttribute('src')).toBe('https://x.test/second');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when the image itself fails, as on an expired link, and Try again fetches a fresh link', async () => {
    links.push(good('https://x.test/first'), good('https://x.test/second'));
    await renderPhoto();
    fireEvent.error(screen.getByAltText('Receipt'));
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load the receipt');
    expect(screen.queryByAltText('Receipt')).toBeNull();
    await tryAgain();
    expect(screen.getByAltText('Receipt').getAttribute('src')).toBe('https://x.test/second');
    expect(calls.filter((c) => c.kind === 'link')).toHaveLength(2);
  });
});

// Bank messages a phone sends (docs/decisions.md, "Bank messages arrive by
// themselves").
describe('A captured bank message', () => {
  const SMS = { ...ITEM, source: 'sms', raw_text: 'Purchase of AED 120.00', parsed_category_id: 'c1', parsed_account_id: 'acc-1', parsed_currency: 'AED', parsed_kind: 'expense', confidence: 0.95, date_guessed: false, created_at: new Date().toISOString() };
  const recorded = { id: 'tx-9', account_id: 'acc-1', amount: -120, kind: 'expense', merchant: 'Carrefour', occurred_at: '2026-09-05' };
  const draw = (transactions) =>
    renderScreen(<Inbox household={{ id: 'hh' }} members={MEMBERS} accounts={ACCOUNTS} categories={[{ id: 'c1', name: 'Groceries', kind: 'expense' }]} data={{ intake: [SMS], categoryRules: [], transactions, fxRates: [], errors: {}, reload: () => Promise.resolve() }} />);
  beforeEach(() => {
    calls.length = 0;
  });
  it('says where it came from, and is approved with the rest', () => {
    draw([]);
    expect(screen.getByText(/ · Bank SMS$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve 1 read cleanly' })).toBeTruthy();
  });
  it('is not approved in bulk when the payment is already recorded', () => {
    draw([recorded]);
    expect(screen.queryByRole('button', { name: /Approve \d+ read cleanly/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Set aside 1 already recorded' })).toBeTruthy();
    expect(screen.getByText('0 read cleanly')).toBeTruthy();
  });
});
