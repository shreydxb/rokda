import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { renderScreen } from '../../test/renderScreen';

// Category changes made in place, from the list.
const writes = vi.hoisted(() => ({ updates: [], edits: [], changed: 1 }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      update: (row) => ({
        eq: (col, id) => ({
          is: (col2, value) => ({
            select: () => {
              writes.updates.push({ table, row, id, guard: [col2, value] });
              return Promise.resolve({ data: Array.from({ length: writes.changed }, () => ({ id })), error: null });
            },
          }),
        }),
      }),
      insert: (rows) => {
        writes.edits.push({ table, rows });
        return Promise.resolve({ error: null });
      },
      // Reads an opened editor makes (its history): nothing there.
      select: () => {
        const chain = { then: (resolve) => resolve({ data: [], error: null }) };
        for (const m of ['eq', 'in', 'or', 'order', 'limit']) chain[m] = () => chain;
        return chain;
      },
    }),
  },
}));

// The sidebar scope, set per test: Both, or one member's view.
const scopeState = vi.hoisted(() => ({ scope: 'both' }));
vi.mock('../../lib/ScopeContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useScope: () => ({ scope: scopeState.scope, setScope: () => {} }),
}));

const { default: Activity } = await import('./Activity');

beforeEach(() => {
  scopeState.scope = 'both';
  writes.updates.length = 0;
  writes.edits.length = 0;
  writes.changed = 1;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 15, 12));
});
afterEach(() => {
  vi.useRealTimers();
});

const MEMBERS = [
  { id: 'm1', display_name: 'Alex' },
  { id: 'm2', display_name: 'Sam' },
];
const ACCOUNTS = [{ id: 'a1', name: 'ENBD', type: 'credit_card', archived_at: null, is_shared: true }];
const CATEGORIES = [{ id: 'c1', name: 'Groceries', kind: 'expense', parent_id: null }];

// The address Activity is showing, to check what its filters wrote there.
function LocationProbe() {
  return <output data-testid="location">{useLocation().search}</output>;
}
const currentSearch = () => screen.getByTestId('location').textContent;

function renderActivity(transactions, { url = '/money', categories = CATEGORIES, accounts = ACCOUNTS, links = [], reload = vi.fn().mockResolvedValue(undefined) } = {}) {
  return renderScreen(
    <MemoryRouter initialEntries={[url]}>
      <LocationProbe />
      <Activity
        household={{ id: 'h' }}
        members={MEMBERS}
        me={{ id: 'm1' }}
        loading={false}
        data={{ transactions, accounts, categories, transactionLinks: links, reload }}
      />
    </MemoryRouter>,
  );
}

// The table card's figures: "Spent 100Income 500".
const summary = () => document.querySelector('.mn-summary').textContent;
const merchants = () => [...document.querySelectorAll('.om-tx-row .mn-open')].map((b) => b.textContent);

describe('Activity: the summary on the table', () => {
  it('names the count, and gives Spent and Income', () => {
    renderActivity([
      { id: 't1', amount: -100, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, category_id: 'c1', merchant: 'Grocer' },
      { id: 't2', amount: 500, kind: 'income', occurred_at: '2026-10-04', is_shared: true, merchant: 'Employer' },
    ]);
    expect(screen.getByRole('region', { name: '2 transactions' })).toBeTruthy();
    expect(summary()).toMatch(/Spent\s*100/);
    expect(summary()).toMatch(/Income\s*500/);
  });

  it('says nothing matches when the month is empty', () => {
    renderActivity([{ id: 't1', amount: -100, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, merchant: 'Grocer' }], { url: '/money?q=nothing' });
    expect(screen.getByText('Nothing matches')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(currentSearch()).toBe('');
  });

  // The fresh review of 4a: refunds that outweigh purchases are money back,
  // and the figure keeps its sign.
  it('keeps the sign of Spent when refunds outweigh purchases', () => {
    renderActivity([{ id: 'r', amount: 25, kind: 'refund', occurred_at: '2026-10-05', is_shared: true, category_id: 'c1', merchant: 'Shop' }]);
    expect(summary()).toMatch(/Spent\s*−25/);
  });

  // The reviewer's case: a shared expense of 100 and a shared refund of 20.
  const SHARED_PAIR = [
    { id: 't1', amount: -100, kind: 'expense', occurred_at: '2026-10-10', is_shared: true, category_id: 'c1', merchant: 'Grocer' },
    { id: 't2', amount: 20, kind: 'refund', occurred_at: '2026-10-10', is_shared: true, category_id: 'c1', merchant: 'Grocer' },
  ];

  it('nets a refund against spend and, under Me, counts half of each shared record', () => {
    scopeState.scope = 'me';
    renderActivity(SHARED_PAIR);
    expect(summary()).toMatch(/Spent\s*40/);
    expect(summary()).toMatch(/Income\s*0/);
    fireEvent.click(screen.getByRole('button', { name: 'About these totals' }));
    const note = screen.getByRole('note').textContent;
    expect(note).toMatch(/purchases 50 less refunds 10/);
    expect(note).toMatch(/Shared records count half/);
  });

  // In one person's view the amount is their part, so the column adds up to
  // the totals; the whole amount is beneath it (design/prototype).
  it("shows a shared row's part, with the whole amount beneath", () => {
    scopeState.scope = 'partner';
    renderActivity(SHARED_PAIR.slice(0, 1));
    const amount = document.querySelector('.om-tx-row .mn-amt').textContent;
    expect(amount).toMatch(/^−50/);
    expect(amount).toMatch(/half of −100/);
  });

  it('gives the calendar the same figures as the summary', () => {
    scopeState.scope = 'me';
    renderActivity(SHARED_PAIR);
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
    const day = [...document.querySelectorAll('.cal-cell')].find((c) => c.querySelector('.cal-daynum')?.textContent === '10');
    expect(day.querySelector('.cal-spend').textContent).toBe('−40');
    expect(day.querySelector('.cal-income')).toBeNull();
  });
});

describe('Activity: posted and scheduled records', () => {
  const ROWS = [
    { id: 'past', amount: -100, kind: 'expense', occurred_at: '2026-10-15', is_shared: true, merchant: 'Today' },
    { id: 'next', amount: -300, kind: 'expense', occurred_at: '2026-10-20', is_shared: true, merchant: 'Next week' },
  ];

  it('counts posted records by default and says how many scheduled ones it left out', () => {
    renderActivity(ROWS);
    expect(screen.getByRole('region', { name: '1 transaction' })).toBeTruthy();
    expect(summary()).toMatch(/Spent\s*100/);
    expect(screen.queryByText('Next week')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1 scheduled not counted' }));
    expect(currentSearch()).toBe('?dates=all');
    expect(summary()).toMatch(/Spent\s*400/);
    const row = screen.getByText('Next week').closest('tr');
    expect(within(row).getByText('Scheduled')).toBeTruthy();
  });

  it('shows only scheduled records when asked, from More', () => {
    renderActivity(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /^More/ }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Which dates' })).getByRole('button', { name: 'Scheduled' }));
    expect(screen.getByText('Next week')).toBeTruthy();
    expect(screen.queryByText('Today')).toBeNull();
  });
});

describe('Activity: what a row says about itself', () => {
  const row = (extra) => ({ id: 't1', amount: -50, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, category_id: 'c1', merchant: 'Carrefour', ...extra });

  it('flags a low-confidence reading, and a very low one as needing attention', () => {
    renderActivity([row({ confidence: 0.7 }), row({ id: 't2', merchant: 'Other', confidence: 0.4 })]);
    expect(screen.getByText('Low confidence')).toBeTruthy();
    expect(screen.getByText('Needs attention')).toBeTruthy();
  });

  it('shows no flag for a confident or hand-entered record', () => {
    renderActivity([row({ confidence: 0.95 }), row({ id: 't2', merchant: 'Manual entry', confidence: null })]);
    expect(screen.queryByText('Low confidence')).toBeNull();
    expect(screen.queryByText('Needs attention')).toBeNull();
  });

  it('prefers Needs review over a confidence flag', () => {
    renderActivity([row({ confidence: 0.4, needs_review: true })]);
    expect(screen.getByText('Needs review')).toBeTruthy();
    expect(screen.queryByText('Needs attention')).toBeNull();
  });

  // The pairs Month end asks about (lib/duplicates.js), marked where they are
  // listed too.
  it('marks a possible duplicate, and not a pair said to be real', () => {
    const pair = [row(), row({ id: 't2', occurred_at: '2026-10-06', account_id: 'a1' })].map((t) => ({ ...t, account_id: 'a1' }));
    const { unmount } = renderActivity(pair);
    expect(screen.getAllByText('Possible duplicate')).toHaveLength(2);
    unmount();
    renderActivity(pair, { links: [{ id: 'l', kind: 'duplicate_confirmed', from_transaction_id: 't1', to_transaction_id: 't2' }] });
    expect(screen.queryByText('Possible duplicate')).toBeNull();
  });

  it("puts the owner's initial beside the account", () => {
    renderActivity([row({ is_shared: false, owner_member_id: 'm2', account_id: 'a1' })]);
    const account = document.querySelector('.om-tx-row .mn-acct');
    expect(within(account).getByRole('img', { name: 'Sam' }).textContent).toBe('S');
    expect(account.textContent).toMatch(/ENBD/);
  });
});

describe('Activity: a category chosen in the list', () => {
  const CATS = [
    { id: 'food', name: 'Food', kind: 'expense', parent_id: null },
    { id: 'c1', name: 'Groceries', kind: 'expense', parent_id: 'food' },
    { id: 'pay', name: 'Salary', kind: 'income', parent_id: null },
  ];
  const BARE = { id: 't1', amount: -50, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, category_id: null, merchant: 'Shop' };

  it('offers the categories an expense can be filed under, and saves the one chosen with its history', async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    renderActivity([BARE], { categories: CATS, reload });
    const select = screen.getByRole('combobox', { name: 'Category for Shop' });
    expect([...select.options].map((o) => o.textContent)).toEqual(['Uncategorised', 'Food › Groceries']);
    await act(async () => fireEvent.change(select, { target: { value: 'c1' } }));
    expect(writes.updates).toEqual([{ table: 'transactions', row: { category_id: 'c1' }, id: 't1', guard: ['category_id', null] }]);
    expect(writes.edits).toEqual([{ table: 'transaction_edits', rows: [{ transaction_id: 't1', field: 'category', old_value: 'Uncategorised', new_value: 'Groceries' }] }]);
    expect(reload).toHaveBeenCalled();
  });

  it('says so when the record was changed elsewhere first', async () => {
    writes.changed = 0;
    renderActivity([BARE], { categories: CATS });
    await act(async () => fireEvent.change(screen.getByRole('combobox', { name: 'Category for Shop' }), { target: { value: 'c1' } }));
    expect(screen.getByRole('alert').textContent).toMatch(/changed elsewhere/);
    expect(writes.edits).toEqual([]);
  });

  it('chooses without opening the record', () => {
    renderActivity([BARE], { categories: CATS });
    fireEvent.click(screen.getByRole('combobox', { name: 'Category for Shop' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers income categories for income', () => {
    renderActivity([{ ...BARE, amount: 500, kind: 'income', merchant: 'Employer' }], { categories: CATS });
    expect([...screen.getByRole('combobox', { name: 'Category for Employer' }).options].map((o) => o.textContent)).toEqual(['Uncategorised', 'Salary']);
  });

  // A linked refund is filed under its purchase's category, and the
  // database refuses one of its own (the fresh review of 4a).
  it('offers none for a refund linked to its purchase', () => {
    const purchase = { ...BARE, id: 'p', merchant: 'Shop' };
    const refund = { ...BARE, id: 'r', amount: 20, kind: 'refund', merchant: 'Shop refund' };
    renderActivity([purchase, refund], { categories: CATS, links: [{ id: 'l', kind: 'refund', from_transaction_id: 'p', to_transaction_id: 'r' }] });
    expect(screen.queryByRole('combobox', { name: 'Category for Shop refund' })).toBeNull();
    expect(screen.getByText('Shop refund').closest('tr').querySelector('.mn-cat').textContent).toBe('With its purchase');
  });

  it('names the category of a record that has one, and leaves transfers and splits alone', () => {
    renderActivity([{ ...BARE, category_id: 'c1' }], { categories: CATS });
    expect(screen.queryByRole('combobox', { name: 'Category for Shop' })).toBeNull();
    expect(document.querySelector('.om-tx-row .mn-cat').textContent).toBe('Groceries');
  });
});

describe('Activity: dates', () => {
  const ROWS = [
    { id: 'a', amount: -40, kind: 'expense', occurred_at: '2026-08-10', is_shared: true, account_id: 'a1', merchant: 'August shop' },
    { id: 'b', amount: -60, kind: 'expense', occurred_at: '2026-10-12', is_shared: true, account_id: 'a1', merchant: 'October shop' },
  ];

  it('shows this month by default, and steps a month at a time', () => {
    renderActivity(ROWS);
    expect(merchants()).toEqual(['October shop']);
    expect(screen.getByRole('combobox', { name: 'Dates' }).value).toBe('month');
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(currentSearch()).toBe('?month=2026-08');
    expect(merchants()).toEqual(['August shop']);
  });

  it('shows every date, and offers a range of its own', () => {
    renderActivity(ROWS);
    fireEvent.change(screen.getByRole('combobox', { name: 'Dates' }), { target: { value: 'all' } });
    expect(currentSearch()).toBe('?range=all');
    expect(merchants()).toEqual(['October shop', 'August shop']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Dates' }), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-08-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-08-20' } });
    expect(currentSearch()).toBe('?from=2026-08-01&to=2026-08-20');
    expect(merchants()).toEqual(['August shop']);
  });

  it("opens on a link's month, a group including its subcategories", () => {
    const cats = [
      { id: 'g', name: 'Transport', kind: 'expense', parent_id: null },
      { id: 'fuel', name: 'Fuel', kind: 'expense', parent_id: 'g' },
    ];
    renderActivity(
      [
        { id: 'p', amount: -40, kind: 'expense', occurred_at: '2026-09-10', is_shared: true, category_id: 'fuel', merchant: 'Pump' },
        { id: 't', amount: -60, kind: 'expense', occurred_at: '2026-09-12', is_shared: true, category_id: 'g', merchant: 'Taxi' },
        { id: 'o', amount: -70, kind: 'expense', occurred_at: '2026-10-02', is_shared: true, category_id: 'fuel', merchant: 'Pump October' },
      ],
      { url: '/money?tab=activity&cat=g&from=2026-09-01&to=2026-09-30', categories: cats },
    );
    expect(document.querySelector('.ds-stepper-label').textContent).toBe('Sep 2026');
    expect(merchants()).toEqual(['Taxi', 'Pump']);
    expect(screen.getByRole('combobox', { name: 'Category' }).value).toBe('g');
    expect(summary()).toMatch(/Spent\s*100/);
  });

  // The review of the revamp, 4a: clearing both fields went back to this
  // month while the select still said Custom.
  it('reads both custom dates cleared as All dates', () => {
    renderActivity(ROWS, { url: '/money?from=2026-08-01&to=2026-08-20' });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    expect(currentSearch()).toBe('?to=2026-08-20');
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '' } });
    expect(currentSearch()).toBe('?range=all');
    const dates = screen.getByRole('combobox', { name: 'Dates' });
    expect(dates.value).toBe('all');
    expect(merchants()).toEqual(['October shop', 'August shop']);
  });

  it('says a range that is not a whole month by its ends', () => {
    renderActivity(ROWS, { url: '/money?from=2026-10-01&to=2026-10-15' });
    const dates = screen.getByRole('combobox', { name: 'Dates' });
    expect(dates.options[dates.selectedIndex].textContent).toBe('1 Oct – 15 Oct 2026');
    expect(screen.getByLabelText('From').value).toBe('2026-10-01');
  });

  it('offers a way back from a month before the records start', () => {
    renderActivity(ROWS, { url: '/money?month=2026-03' });
    expect(screen.getByText('No transactions in March 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Oct 2026' }));
    expect(currentSearch()).toBe('');
  });
});

describe('Activity: filters', () => {
  const ROWS = [
    { id: 'a', amount: -40, kind: 'expense', occurred_at: '2026-10-10', is_shared: true, account_id: 'a1', merchant: 'Bank shop' },
    { id: 'b', amount: -60, kind: 'expense', occurred_at: '2026-10-12', is_shared: true, account_id: 'a2', merchant: 'Card shop' },
    { id: 'c', amount: 25, kind: 'refund', occurred_at: '2026-10-13', is_shared: true, account_id: 'a2', merchant: 'Card refund' },
  ];
  const TWO_ACCOUNTS = [...ACCOUNTS, { id: 'a2', name: 'Debit card', type: 'checking', archived_at: null, is_shared: true }];

  it('narrows by account and, from More, by type; names each, and clears them', () => {
    renderActivity(ROWS, { accounts: TWO_ACCOUNTS });
    fireEvent.change(screen.getByRole('combobox', { name: 'Account' }), { target: { value: 'a2' } });
    fireEvent.click(screen.getByRole('button', { name: /^More/ }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), { target: { value: 'refund' } });
    expect(merchants()).toEqual(['Card refund']);
    expect(screen.getByRole('button', { name: 'More, 1 set' })).toBeTruthy();
    const chips = screen.getByRole('list', { name: 'Filters' });
    fireEvent.click(within(chips).getByRole('button', { name: 'Remove Refunds' }));
    expect(currentSearch()).toBe('?acct=a2');
    fireEvent.click(within(chips).getByRole('button', { name: 'Clear' }));
    expect(currentSearch()).toBe('');
    expect(merchants()).toHaveLength(3);
  });

  it('writes the category and Needs review to the address', () => {
    renderActivity(ROWS);
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'c1' } });
    fireEvent.click(screen.getByRole('button', { name: /^More/ }));
    fireEvent.click(screen.getByRole('switch', { name: 'Needs review only' }));
    expect(currentSearch()).toBe('?cat=c1&review=1');
  });

  it('sorts by date or amount from the column headings', () => {
    renderActivity(ROWS);
    expect(merchants()).toEqual(['Card refund', 'Card shop', 'Bank shop']);
    fireEvent.click(screen.getByRole('button', { name: 'Amount' }));
    expect(merchants()).toEqual(['Card shop', 'Bank shop', 'Card refund']);
    expect(screen.getByRole('columnheader', { name: 'Amount' }).getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: 'Amount' }));
    expect(merchants()).toEqual(['Card refund', 'Bank shop', 'Card shop']);
    fireEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(currentSearch()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(currentSearch()).toBe('?sort=oldest');
    expect(merchants()).toEqual(['Bank shop', 'Card shop', 'Card refund']);
  });
});

describe('Activity: transfers', () => {
  it('labels each side by where the money went and leaves both out of the totals', () => {
    const accounts = [...ACCOUNTS, { id: 'a2', name: 'Savings', type: 'savings', archived_at: null, is_shared: true }];
    const rows = [
      { id: 'e', amount: -100, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, account_id: 'a1', merchant: 'Grocer', category_id: 'c1' },
      { id: 'o', amount: -500, kind: 'transfer', occurred_at: '2026-10-06', is_shared: true, account_id: 'a1' },
      { id: 'i', amount: 500, kind: 'transfer', occurred_at: '2026-10-06', is_shared: true, account_id: 'a2' },
    ];
    renderActivity(rows, { accounts, links: [{ id: 'l', kind: 'transfer', from_transaction_id: 'o', to_transaction_id: 'i' }] });
    expect(screen.getByText('To Savings')).toBeTruthy();
    expect(screen.getByText('From ENBD')).toBeTruthy();
    expect(summary()).toMatch(/Spent\s*100/);
    expect(summary()).toMatch(/Income\s*0/);
    fireEvent.click(screen.getByRole('button', { name: 'About these totals' }));
    expect(screen.getByRole('note').textContent).toMatch(/2 transfers between your own accounts count as neither/);
  });
});

describe('Activity: the calendar', () => {
  const ROWS = [
    { id: 'a', amount: -40, kind: 'expense', occurred_at: '2026-10-10', is_shared: true, category_id: 'c1', merchant: 'Grocer' },
    { id: 'b', amount: -60, kind: 'expense', occurred_at: '2026-10-10', is_shared: true, category_id: 'c1', merchant: 'Cafe' },
    { id: 'c', amount: -70, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'c1', merchant: 'September' },
  ];

  // The header's stepper moves it; it has no month buttons of its own.
  it("shows the stepper's month", () => {
    renderActivity(ROWS, { url: '/money?view=calendar&month=2026-09' });
    expect(screen.getByRole('region', { name: 'September 2026' })).toBeTruthy();
    expect(screen.queryByText('← Prev')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Previous month' })).toHaveLength(1);
    const day = [...document.querySelectorAll('.cal-cell')].find((c) => c.querySelector('.cal-daynum')?.textContent === '2');
    expect(day.querySelector('.cal-spend').textContent).toBe('−70');
  });

  it("opens a day's records in a dialog, and opens one from it", () => {
    renderActivity(ROWS, { url: '/money?view=calendar' });
    const day = [...document.querySelectorAll('.cal-cell')].find((c) => c.querySelector('.cal-daynum')?.textContent === '10');
    fireEvent.click(day);
    const dialog = screen.getByRole('dialog', { name: /10 October 2026/ });
    expect(within(dialog).getByText('2 transactions · spent 100')).toBeTruthy();
    const list = within(dialog).getByRole('region', { name: '10 Oct · 2 transactions' });
    expect(within(list).getByText('Grocer')).toBeTruthy();
    // The day's dialog closes, and the editor opens on its own.
    fireEvent.click(within(list).getByText('Cafe'));
    expect(screen.queryByRole('dialog', { name: /10 October 2026/ })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Edit transaction' })).toBeTruthy();
  });

  // The review of the revamp, 4a: a quarter or a year put the calendar on
  // its first month without a word.
  it('shows a longer range at its latest month, and says so', () => {
    renderActivity(ROWS, { url: '/money?view=calendar&from=2026-07-01&to=2026-09-30' });
    expect(screen.getByRole('region', { name: 'September 2026' })).toBeTruthy();
    expect(screen.getByText(/The calendar shows one month: September 2026/)).toBeTruthy();
    // The stepper names the month drawn.
    expect(document.querySelector('.ds-stepper-label').textContent).toBe('Sep 2026');
  });

  it('says nothing more for a range inside one month', () => {
    renderActivity(ROWS, { url: '/money?view=calendar&from=2026-10-01&to=2026-10-12' });
    expect(screen.getByRole('region', { name: 'October 2026' })).toBeTruthy();
    expect(screen.queryByText(/The calendar shows one month/)).toBeNull();
  });

  it("closes the day's dialog on Escape and on its close button", () => {
    renderActivity(ROWS, { url: '/money?view=calendar' });
    const day = () => [...document.querySelectorAll('.cal-cell')].find((c) => c.querySelector('.cal-daynum')?.textContent === '10');
    fireEvent.click(day());
    fireEvent.keyDown(screen.getByRole('dialog', { name: /10 October 2026/ }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /10 October 2026/ })).toBeNull();
    fireEvent.click(day());
    fireEvent.click(within(screen.getByRole('dialog', { name: /10 October 2026/ })).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: /10 October 2026/ })).toBeNull();
  });
});

// From Insights (the revamp, phase 4; design/prototype actMerchants): the
// month's spending by merchant, net of refunds, and a merchant opens its
// records.
describe('Activity: Merchants', () => {
  const ROWS = [
    { id: 'a', amount: -100, kind: 'expense', occurred_at: '2026-10-10', is_shared: true, category_id: 'c1', merchant: 'Grocer' },
    { id: 'r', amount: 20, kind: 'refund', occurred_at: '2026-10-11', is_shared: true, category_id: 'c1', merchant: 'Grocer' },
    { id: 'b', amount: -30, kind: 'expense', occurred_at: '2026-10-03', is_shared: true, category_id: 'c1', merchant: 'Cafe' },
    { id: 'c', amount: -30, kind: 'expense', occurred_at: '2026-10-04', is_shared: true, category_id: 'c1', merchant: 'Cafe' },
    { id: 'd', amount: -20, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, category_id: 'c1', merchant: 'Taxi' },
    { id: 'e', amount: -20, kind: 'expense', occurred_at: '2026-10-06', is_shared: true, category_id: 'c1', merchant: 'Kiosk' },
    { id: 's', amount: -999, kind: 'expense', occurred_at: '2026-09-06', is_shared: true, category_id: 'c1', merchant: 'September' },
  ];

  it("ranks the month's merchants net of refunds, with how many were paid and the top three's share", () => {
    renderActivity(ROWS);
    fireEvent.click(screen.getByRole('button', { name: 'Merchants' }));
    expect(currentSearch()).toBe('?view=merchants');
    const card = screen.getByRole('region', { name: 'Merchants · Oct 2026' });
    const labels = [...card.querySelectorAll('.ds-bl-label')].map((l) => l.textContent);
    expect(labels).toEqual(['Grocer · 1', 'Cafe · 2', 'Taxi · 1', 'Kiosk · 1']);
    expect(within(card).getByText('80')).toBeTruthy();
    const figures = screen.getByRole('region', { name: 'Merchants paid' });
    expect(figures.textContent).toMatch(/Merchants paid\s*4/);
    expect(figures.textContent).toMatch(/Top three\s*89%\s*of 180 spent/);
    // It is the month's spending whatever the filters, so they are not offered.
    expect(screen.queryByRole('combobox', { name: 'Category' })).toBeNull();
  });

  // The filters are not offered on Merchants, so none of them may hide the
  // merchant's records once it is chosen (the fresh review of 4a).
  it('opens them with no other filter left on', () => {
    renderActivity(ROWS, { url: '/money?view=merchants&cat=other&acct=a9&kind=income' });
    fireEvent.click(screen.getByRole('button', { name: /^Cafe/ }));
    expect(currentSearch()).toBe('?q=Cafe');
    expect(merchants()).toEqual(['Cafe', 'Cafe']);
  });

  // The review of the revamp, 4a: a quarter, a year or every date counted
  // only the range's first month.
  it('counts every date in a longer range, and names it', () => {
    renderActivity(ROWS, { url: '/money?view=merchants&from=2026-09-01&to=2026-10-15' });
    const card = screen.getByRole('region', { name: 'Merchants · 1 Sep – 15 Oct 2026' });
    const labels = [...card.querySelectorAll('.ds-bl-label')].map((l) => l.textContent);
    expect(labels[0]).toBe('September · 1');
    expect(labels).toHaveLength(5);
  });

  it('counts every date on All dates', () => {
    renderActivity(ROWS, { url: '/money?view=merchants&range=all' });
    expect(screen.getByRole('region', { name: 'Merchants · All dates' })).toBeTruthy();
    expect(screen.getByText('September')).toBeTruthy();
  });

  // The dates Merchants counted stay, so the list it opens is the one it
  // counted: it fell back to this month and could open empty (SHR-424).
  it("keeps a range's dates when a merchant is chosen", () => {
    renderActivity(ROWS, { url: '/money?view=merchants&from=2026-09-01&to=2026-10-15' });
    fireEvent.click(screen.getByRole('button', { name: /^September/ }));
    expect(currentSearch()).toBe('?q=September&from=2026-09-01&to=2026-10-15');
    expect(merchants()).toEqual(['September']);
  });

  it('keeps All dates when a merchant is chosen', () => {
    renderActivity(ROWS, { url: '/money?view=merchants&range=all' });
    fireEvent.click(screen.getByRole('button', { name: /^September/ }));
    expect(new URLSearchParams(currentSearch()).get('range')).toBe('all');
    expect(merchants()).toEqual(['September']);
  });

  // Budget's links give a whole month as a range; it opens as that month.
  it("keeps a link's whole month when a merchant is chosen", () => {
    renderActivity(ROWS, { url: '/money?view=merchants&from=2026-09-01&to=2026-09-30' });
    fireEvent.click(screen.getByRole('button', { name: /^September/ }));
    expect(currentSearch()).toBe('?q=September&month=2026-09');
    expect(merchants()).toEqual(['September']);
  });

  it('keeps the month shown when a merchant is chosen', () => {
    renderActivity(ROWS, { url: '/money?view=merchants&month=2026-09' });
    fireEvent.click(screen.getByRole('button', { name: /^September/ }));
    expect(currentSearch()).toBe('?q=September&month=2026-09');
    expect(merchants()).toEqual(['September']);
  });

  it('opens the records of a merchant chosen', () => {
    renderActivity(ROWS, { url: '/money?view=merchants' });
    fireEvent.click(screen.getByRole('button', { name: /^Cafe/ }));
    expect(currentSearch()).toBe('?q=Cafe');
    expect(merchants()).toEqual(['Cafe', 'Cafe']);
  });
});
