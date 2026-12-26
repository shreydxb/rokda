import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/dom';
import { act } from 'react';
import { MemoryRouter } from 'react-router';
import { renderScreen as renderBare } from '../../test/renderScreen';

// The screen reads its month from the address, so it renders inside a router.
const renderScreen = (ui) => renderBare(<MemoryRouter>{ui}</MemoryRouter>);
import Budget from './Budget';

// What a save sends, for the editor's month (E2-2).
const { upserts, updates, updateResult } = vi.hoisted(() => ({ upserts: [], updates: [], updateResult: { next: null } }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      upsert: (rows) => {
        upserts.push(rows);
        return Promise.resolve({ error: null });
      },
      // A limit typed in place (the revamp, phase 4b).
      update: (row) => ({
        eq: (col, id) => ({
          select: () => {
            updates.push({ table, row, id });
            // A test can make the next save fail, or find nothing to change.
            const result = updateResult.next ?? { data: [{ id }], error: null };
            updateResult.next = null;
            return Promise.resolve(result);
          },
        }),
      }),
    }),
  },
}));

describe('Budget: household share', () => {
  const TWO = [
    { id: 'm1', display_name: 'Alex' },
    { id: 'm2', display_name: 'Sam' },
  ];
  const CATS = [
    { id: 'housing', name: 'Housing', kind: 'expense', parent_id: null },
    { id: 'rent', name: 'Rent', kind: 'expense', parent_id: 'housing' },
    { id: 'family', name: 'Family Support', kind: 'expense', parent_id: null },
    { id: 'remit', name: 'Family remittance', kind: 'expense', parent_id: 'family', owner_member_id: 'm2' },
  ];
  const renderShare = (members) =>
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={members}
        loading={false}
        data={{
          categories: CATS,
          budgets: [
            { id: 'b1', category_id: 'rent', year: 2026, month: 9, amount: 6000 },
            { id: 'b2', category_id: 'remit', year: 2026, month: 9, amount: 400 },
          ],
          transactions: [{ id: 't1', amount: -6000, kind: 'expense', occurred_at: '2026-09-01', is_shared: true, category_id: 'rent', account_id: 'a1' }],
          accounts: [{ id: 'a1', owner_member_id: 'm1', is_shared: false }],
          recurring: [
            { id: 'r1', amount: 30000, cadence: 'monthly', next_due_date: '2026-09-30', owner_member_id: 'm1', is_shared: false },
            { id: 'r2', amount: 10000, cadence: 'monthly', next_due_date: '2026-09-25', owner_member_id: 'm2', is_shared: false },
          ],
          reload: vi.fn().mockResolvedValue(undefined),
        }}
      />,
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 3));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('splits shared lines by income and gives the one transfer that evens it up', () => {
    renderShare(TWO);
    const section = screen.getByRole('region', { name: 'Household share' });
    expect(section.textContent).toMatch(/Alex 75% · Sam 25%/);
    // Her part of the rent he paid: 25% of 6,000.
    expect(section.querySelector('.bud-share-settle').textContent).toMatch(/To even up so far\s*1,500 from Sam to Alex/);
    expect(section.textContent).not.toMatch(/owes/);
  });

  it('marks one person’s own lines in the budget with their initial', () => {
    renderShare(TWO);
    const row = screen.getByText('Family Support › Family remittance').closest('tr');
    expect(within(row).getByRole('img', { name: 'Sam' })).toBeTruthy();
  });

  // The review of the revamp, 4b: the old card ended in the shared lines'
  // totals, which each person's share is split from.
  it('ends with the shared lines in all', () => {
    renderShare(TWO);
    const section = screen.getByRole('region', { name: 'Planned and paid by person' });
    const foot = within(section).getByRole('rowheader', { name: 'Shared lines' }).closest('tr');
    expect(foot.textContent).toMatch(/6,000/);
  });

  // The review of the revamp, 4b: a group row no longer showed whose it is.
  it('marks a group that is one person’s with their initial', () => {
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={TWO}
        loading={false}
        data={{
          categories: [
            { id: 'family', name: 'Family Support', kind: 'expense', parent_id: null, owner_member_id: 'm2' },
            { id: 'remit', name: 'Family remittance', kind: 'expense', parent_id: 'family' },
            { id: 'gifts', name: 'Family gifts', kind: 'expense', parent_id: 'family' },
          ],
          budgets: [
            { id: 'b1', category_id: 'remit', year: 2026, month: 9, amount: 400 },
            { id: 'b2', category_id: 'gifts', year: 2026, month: 9, amount: 100 },
          ],
          transactions: [],
          accounts: [],
          recurring: [],
          reload: vi.fn().mockResolvedValue(undefined),
        }}
      />,
    );
    const group = screen.getByText('Family Support', { selector: '.bud-name' }).closest('tr');
    expect(within(group).getByRole('img', { name: 'Sam' })).toBeTruthy();
  });

  it('is not shown for a household of one', () => {
    renderShare(TWO.slice(0, 1));
    expect(screen.queryByRole('region', { name: 'Household share' })).toBeNull();
  });
});

const MEMBERS = [{ id: 'm1', display_name: 'Alex' }];
const CATEGORIES = [
  { id: 'util', name: 'Utilities', kind: 'expense', parent_id: null },
  { id: 'dewa', name: 'DEWA', kind: 'expense', parent_id: 'util' },
];

function renderBudget({ budgets, transactions }) {
  return renderScreen(
    <Budget
      household={{ id: 'h' }}
      me={{ id: 'm1' }}
      members={MEMBERS}
      loading={false}
      data={{ transactions, categories: CATEGORIES, budgets, reload: vi.fn().mockResolvedValue(undefined) }}
    />,
  );
}

beforeEach(() => {
  // Early in the month (3/30 elapsed, well under the 1/3 pace-projection
  // threshold) -- the exact window where a real overspend used to be
  // invisible because "over" only ever looked at the projected close.
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 3));
});

afterEach(() => {
  vi.useRealTimers();
});

// The month as the prototype lays it out (the revamp, phase 4b): the spent of
// budget with its verdict, the table with each line's usual, a limit typed in
// place, and a line's records beneath it.
describe('Budget: the month', () => {
  const CATS = [
    { id: 'food', name: 'Food', kind: 'expense', parent_id: null },
    { id: 'groc', name: 'Groceries', kind: 'expense', parent_id: 'food' },
    { id: 'dine', name: 'Dining out', kind: 'expense', parent_id: 'food' },
    { id: 'shop', name: 'Shopping', kind: 'expense', parent_id: null },
  ];
  const BUDGETS = [
    { id: 'b1', category_id: 'groc', year: 2026, month: 9, amount: 1000 },
    { id: 'b2', category_id: 'dine', year: 2026, month: 9, amount: 400 },
  ];
  const TXNS = [
    { id: 't1', amount: -300, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'groc', merchant: 'Grocer' },
    { id: 't2', amount: -450, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'dine', merchant: 'Cafe' },
    { id: 't3', amount: -50, kind: 'expense', occurred_at: '2026-09-01', is_shared: true, category_id: 'food', merchant: 'Market' },
    { id: 't4', amount: -120, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'shop', merchant: 'Store' },
    { id: 't5', amount: -30, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: null, merchant: 'Unknown' },
    // August, for the usual month.
    { id: 'a1', amount: -200, kind: 'expense', occurred_at: '2026-08-10', is_shared: true, category_id: 'dine', merchant: 'Cafe' },
  ];
  const reload = vi.fn().mockResolvedValue(undefined);
  const onOpenRecords = vi.fn();
  const render = (props = {}) =>
    renderScreen(
      <Budget household={{ id: 'h' }} me={{ id: 'm1' }} members={MEMBERS} loading={false} onOpenRecords={onOpenRecords} data={{ transactions: TXNS, categories: CATS, budgets: BUDGETS, reload }} {...props} />,
    );
  const row = (name) => screen.getByText(name, { selector: '.bud-name' }).closest('tr');

  beforeEach(() => {
    updates.length = 0;
    reload.mockClear();
    onOpenRecords.mockClear();
  });

  it('gives the spent of budget, how far through the month it is, and the verdict', () => {
    render();
    const hero = screen.getByRole('region', { name: 'Spent of budget' });
    expect(hero.textContent).toMatch(/800\s*of 1,400/);
    expect(hero.textContent).toMatch(/57% spent · 10% of month gone/);
    // A third of the month has not gone yet: no word on the pace (the fresh
    // review of 4b), and the limit is not passed.
    expect(within(hero).queryByText('Over pace')).toBeNull();
    expect(within(hero).queryByText('On pace')).toBeNull();
  });

  it('lists a group with its lines, Other for what none of them holds, and says a line is over', () => {
    render();
    expect(row('Food').textContent).toMatch(/800/);
    expect(row('Dining out').textContent).toMatch(/Over by 50/);
    expect(row('Other Food').textContent).toMatch(/50/);
  });

  it("gives each line's usual month, and says when this month is well above it", () => {
    render();
    expect(row('Dining out').querySelector('.bud-usual').textContent).toBe('+125% 200');
    expect(row('Groceries').querySelector('.bud-usual').textContent).toBe('');
  });

  it('says so from ten per cent above the usual', () => {
    const txns = [
      { id: 'n', amount: -110, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'dine', merchant: 'Cafe' },
      { id: 'o', amount: -100, kind: 'expense', occurred_at: '2026-08-10', is_shared: true, category_id: 'dine', merchant: 'Cafe' },
    ];
    render({ data: { transactions: txns, categories: CATS, budgets: BUDGETS, reload } });
    expect(row('Dining out').querySelector('.bud-usual').textContent).toBe('+10% 100');
  });

  // The fresh review of 4b: a refund filed under the group made Other
  // negative, and it showed without its sign.
  it('keeps the sign of an Other that refunds made negative', () => {
    const txns = [...TXNS.filter((t) => t.id !== 't3'), { id: 'r', amount: 50, kind: 'refund', occurred_at: '2026-09-02', is_shared: true, category_id: 'food', merchant: 'Market' }];
    render({ data: { transactions: txns, categories: CATS, budgets: BUDGETS, reload } });
    expect(row('Other Food').querySelector('td:nth-child(2)').textContent).toBe('−50');
  });

  // The review of the whole revamp: a group, the budgeted total and the
  // hero dropped the sign where refunds outweighed spending, as Month end
  // shows it.
  it('keeps the sign on a group, the totals and the hero when refunds outweigh spending', () => {
    const txns = [
      { id: 'r1', amount: 200, kind: 'refund', occurred_at: '2026-09-02', is_shared: true, category_id: 'groc', merchant: 'Grocer' },
      { id: 'r2', amount: 100, kind: 'refund', occurred_at: '2026-09-02', is_shared: true, category_id: 'dine', merchant: 'Cafe' },
    ];
    render({ data: { transactions: txns, categories: CATS, budgets: BUDGETS, reload } });
    expect(row('Food').querySelector('td:nth-child(2)').textContent).toBe('−300');
    expect(screen.getByRole('region', { name: 'Spent of budget' }).textContent).toMatch(/−300\s*of 1,400/);
  });

  it('saves a limit typed in place', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    fireEvent.change(input, { target: { value: '1,200' } });
    await act(async () => fireEvent.focusOut(input));
    expect(updates).toEqual([{ table: 'budgets', row: { amount: 1200 }, id: 'b1' }]);
    expect(reload).toHaveBeenCalled();
  });

  // The fresh review of 4b: a limit with pence showed rounded, and leaving
  // the box saved the rounded figure.
  it('shows a limit with pence as it is, and saves nothing when it was not changed', async () => {
    render({ data: { transactions: TXNS, categories: CATS, budgets: [{ ...BUDGETS[0], amount: 1200.5 }, BUDGETS[1]], reload } });
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    expect(input.value).toBe('1,200.50');
    await act(async () => fireEvent.focusOut(input));
    expect(updates).toEqual([]);
  });

  it('refuses a limit written any other way than as a plain amount', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    for (const text of ['1e3', '-500', '1.5k']) {
      fireEvent.change(input, { target: { value: text } });
      await act(async () => fireEvent.focusOut(input));
    }
    expect(updates).toEqual([]);
    expect(input.value).toBe('1,000');
  });

  // The review of the revamp, 4b: the paths around saving a limit that had
  // no test.
  it('takes a limit with pence or a currency, and saves it on Enter', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    fireEvent.change(input, { target: { value: '1200.50 AED' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => fireEvent.focusOut(input));
    expect(updates.map((u) => u.row)).toEqual([{ amount: 1200.5 }]);
  });

  it('says why when a limit could not be saved, and puts the old one back', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    updateResult.next = { data: null, error: { message: 'The connection dropped.' } };
    fireEvent.change(input, { target: { value: '1,500' } });
    await act(async () => fireEvent.focusOut(input));
    expect(screen.getByRole('alert').textContent).toBe('The connection dropped.');
    expect(input.value).toBe('1,000');
    expect(reload).not.toHaveBeenCalled();
  });

  it('says when the budget was changed elsewhere, and saves nothing', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    updateResult.next = { data: [], error: null };
    fireEvent.change(input, { target: { value: '1,500' } });
    await act(async () => fireEvent.focusOut(input));
    expect(screen.getByRole('alert').textContent).toMatch(/changed elsewhere/);
    expect(input.value).toBe('1,000');
  });

  it('clears the message once a later limit saves', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    updateResult.next = { data: null, error: { message: 'The connection dropped.' } };
    fireEvent.change(input, { target: { value: '1,500' } });
    await act(async () => fireEvent.focusOut(input));
    fireEvent.change(input, { target: { value: '1,600' } });
    await act(async () => fireEvent.focusOut(input));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(reload).toHaveBeenCalled();
  });

  // The review of the revamp, 4b: every bar was "Spent of limit".
  it('names each bar for its line', () => {
    render();
    expect(screen.getByRole('progressbar', { name: 'Groceries: spent of limit' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Dining out: spent of limit' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Budgeted: spent of limit' })).toBeTruthy();
  });

  // The review of the revamp, 4b: the hero reads monthBudgetTrack, as
  // Overview does, and the table works out its total beside it.
  it('gives the same spent and budget in the hero as in the Budgeted row', () => {
    render();
    const total = row('Budgeted');
    const hero = screen.getByRole('region', { name: 'Spent of budget' });
    expect(total.querySelector('td:nth-child(2)').textContent).toBe('800');
    expect(total.querySelector('td:nth-child(3)').textContent).toBe('1,400');
    expect(hero.textContent).toMatch(/800\s*of 1,400/);
  });

  it('leaves a limit that is not a number as it was', async () => {
    render();
    const input = screen.getByRole('textbox', { name: 'Groceries limit' });
    fireEvent.change(input, { target: { value: 'lots' } });
    await act(async () => fireEvent.focusOut(input));
    expect(updates).toEqual([]);
    expect(input.value).toBe('1,000');
  });

  it("opens a line's records beneath it, with the way to all of them and to its budget", () => {
    render();
    fireEvent.click(screen.getByText('Dining out', { selector: '.bud-name' }));
    const records = screen.getByRole('region', { name: 'Dining out this month' });
    expect(within(records).getByText('Cafe')).toBeTruthy();
    fireEvent.click(within(records).getByRole('button', { name: 'All in Activity →' }));
    expect(onOpenRecords).toHaveBeenCalledWith({ categoryId: 'dine', year: 2026, month: 9 });
    fireEvent.click(within(records).getByRole('button', { name: 'Edit budget' }));
    expect(screen.getByRole('dialog', { name: 'Edit budget' })).toBeTruthy();
  });

  // The review of the revamp, 4b: a past month's records said "this month".
  it("names a past month's records for that month", () => {
    vi.setSystemTime(new Date(2026, 9, 3));
    render();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(screen.getByText('Groceries', { selector: '.bud-name' }));
    expect(screen.getByRole('region', { name: 'Groceries in Sep 2026' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Groceries this month' })).toBeNull();
  });

  it('totals the budgeted lines, and opens what was spent outside them', () => {
    render();
    expect(row('Budgeted').textContent).toMatch(/800/);
    expect(row('Outside budget').textContent).toMatch(/150/);
    fireEvent.click(within(row('Outside budget')).getByRole('button', { name: '30 uncategorised' }));
    expect(onOpenRecords).toHaveBeenCalledWith({ categoryId: 'none', year: 2026, month: 9 });
    fireEvent.click(within(row('Outside budget')).getByRole('button', { name: 'Activity →' }));
    expect(onOpenRecords).toHaveBeenLastCalledWith({ year: 2026, month: 9 });
  });

  it('counts the whole group on its one budgeted line, so spending on the group is not "not started"', () => {
    renderBudget({
      budgets: [{ id: 'b1', category_id: 'dewa', year: 2026, month: 9, amount: 300 }],
      transactions: [{ id: 't1', amount: -250, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'util' }],
    });
    expect(row('Utilities › DEWA').textContent).toMatch(/250/);
  });

  it('says over by how much in the hero once the budget is passed, however early', () => {
    renderBudget({
      budgets: [{ id: 'b1', category_id: 'dewa', year: 2026, month: 9, amount: 300 }],
      transactions: [{ id: 't1', amount: -450, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'dewa' }],
    });
    expect(within(screen.getByRole('region', { name: 'Spent of budget' })).getByText('Over by 150')).toBeTruthy();
  });

  it('puts Month and Year, the month and + Budget in the header', () => {
    render();
    expect(screen.getByRole('group', { name: 'View' })).toBeTruthy();
    expect(screen.getByText('Sep 2026', { selector: '.ds-stepper-label' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Budget' })).toBeTruthy();
  });
});

describe('Budget: the year view adds up like a budget sheet', () => {
  const CATS = [
    { id: 'util', name: 'Utilities', kind: 'expense', parent_id: null },
    { id: 'dewa', name: 'DEWA', kind: 'expense', parent_id: 'util' },
    { id: 'net', name: 'Internet', kind: 'expense', parent_id: 'util' },
    { id: 'food', name: 'Groceries', kind: 'expense', parent_id: null },
  ];
  const BUDGETS = [
    { id: 'b1', category_id: 'dewa', year: 2026, month: 8, amount: 300 },
    { id: 'b2', category_id: 'net', year: 2026, month: 8, amount: 200 },
    { id: 'b3', category_id: 'dewa', year: 2026, month: 12, amount: 300 },
    { id: 'b4', category_id: 'net', year: 2026, month: 12, amount: 200 },
  ];
  const TXNS = [
    { id: 'i', amount: 5000, kind: 'income', occurred_at: '2026-08-01', is_shared: true, category_id: null },
    { id: 'd', amount: -120, kind: 'expense', occurred_at: '2026-08-03', is_shared: true, category_id: 'dewa' },
    { id: 'n', amount: -180, kind: 'expense', occurred_at: '2026-08-04', is_shared: true, category_id: 'net' },
    { id: 'p', amount: -50, kind: 'expense', occurred_at: '2026-08-05', is_shared: true, category_id: 'util' }, // on the parent
    { id: 'g', amount: -400, kind: 'expense', occurred_at: '2026-08-06', is_shared: true, category_id: 'food' }, // unbudgeted
  ];

  function openYear() {
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={MEMBERS}
        loading={false}
        data={{ transactions: TXNS, categories: CATS, budgets: BUDGETS, reload: vi.fn() }}
      />,
    );
    fireEvent.click(screen.getByText('Year'));
  }

  const cellTexts = (label) => [...screen.getByText(label, { selector: 'td' }).closest('tr').querySelectorAll('td')].map((td) => td.textContent);

  it('rolls the group up and shows what none of its subcategories holds as Other', () => {
    openYear();
    // August is column 8 (index 8 after the label cell).
    expect(cellTexts('Utilities')[8]).toBe('350');
    expect(cellTexts('DEWA')[8]).toBe('120');
    expect(cellTexts('Internet')[8]).toBe('180');
    expect(cellTexts('Other Utilities')[8]).toBe('50');
  });

  it('keeps budgeted + outside equal to all spending, and nets income against all of it', () => {
    openYear();
    expect(cellTexts('Budgeted subtotal')[8]).toBe('350');
    expect(cellTexts('Outside budget')[8]).toBe('400');
    expect(cellTexts('All spending')[8]).toBe('750');
    expect(cellTexts('Net saved')[8]).toBe('4,250');
    expect(cellTexts('Saved so far')[8]).toBe('4,250');
  });

  it('shows budgets for months ahead, and a year total and share per group', () => {
    openYear();
    const util = cellTexts('Utilities');
    expect(util[12]).toBe('500'); // December's budget
    expect(util[13]).toBe('850'); // 350 spent + 500 budgeted
    expect(util[15]).toBe('47%'); // 350 of the 750 spent
  });

  // The prototype's year (the revamp, phase 4b): the grid in a card, the year
  // stepped from the header; the charts above it, which Overview's months
  // already show, are gone.
  it('is the grid in a card for the year, stepped from the header', () => {
    openYear();
    expect(screen.getByRole('region', { name: '2026 by month' })).toBeTruthy();
    expect(screen.queryByText('Net saved each month')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(screen.getByText('Nothing budgeted for 2025 yet.')).toBeTruthy();
  });
});

describe('Budget: a savings category is a target, not spending', () => {
  const CATS = [
    { id: 'food', name: 'Groceries', kind: 'expense', parent_id: null },
    { id: 'save', name: 'Savings & Investments', kind: 'expense', parent_id: null, is_savings: true },
  ];
  const BUDGETS = [
    { id: 'b1', category_id: 'food', year: 2026, month: 9, amount: 2000 },
    { id: 'b2', category_id: 'save', year: 2026, month: 9, amount: 3000 },
    { id: 'b3', category_id: 'save', year: 2026, month: 10, amount: 3000 },
  ];
  const TXNS = [
    { id: 'i', amount: 10000, kind: 'income', occurred_at: '2026-09-01', is_shared: true, category_id: null },
    { id: 'g', amount: -1500, kind: 'expense', occurred_at: '2026-09-02', is_shared: true, category_id: 'food' },
  ];
  const render = () =>
    renderScreen(
      <Budget household={{ id: 'h' }} me={{ id: 'm1' }} members={MEMBERS} loading={false} data={{ transactions: TXNS, categories: CATS, budgets: BUDGETS, reload: vi.fn() }} />,
    );

  it('keeps the target out of the spending budget', () => {
    render();
    // 1,500 of 2,000 -- not of 5,000.
    expect(screen.getByRole('region', { name: 'Spent of budget' }).textContent).toMatch(/1,500\s*of 2,000/);
    expect(screen.queryByText(/of 5,000/)).toBeNull();
  });

  it('shows the target against what the month saved', () => {
    render();
    const card = screen.getByRole('region', { name: 'Savings target' });
    // 10,000 income less 1,500 spent = 8,500 saved of a 3,000 target.
    expect(card.textContent).toMatch(/8,500\s*of 3,000/);
    expect(within(card).getByText('Target met')).toBeTruthy();
    expect(card.textContent).toMatch(/85% of income saved/);
  });

  it('gives the target its own row in the year view, outside the budgeted subtotal', () => {
    render();
    fireEvent.click(screen.getByText('Year'));
    const cells = (label) => [...screen.getByText(label, { selector: 'td' }).closest('tr').querySelectorAll('td')].map((td) => td.textContent);
    expect(cells('Savings target')[10]).toBe('3,000');
    expect(cells('Budgeted subtotal')[10]).toBe('0');
    expect(screen.queryByText('Savings & Investments', { selector: 'td' })).toBeNull();
  });
});

// Round 2 of the outside review, E2-3: spending that never loaded is not
// spending of nothing. The month read "0 spent" against every budget.
describe('Budget: records that never loaded', () => {
  it('says they could not load instead of showing nothing spent, and offers to try again', () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={[{ id: 'm1', display_name: 'Alex' }]}
        loading={false}
        data={{
          categories: [{ id: 'rent', name: 'Rent', kind: 'expense', parent_id: null }],
          budgets: [{ id: 'b1', category_id: 'rent', year: 2026, month: 9, amount: 6000 }],
          transactions: [],
          errors: { transactions: 'network' },
          loaded: {},
          reload,
        }}
      />,
    );
    expect(screen.getByText('Couldn’t load transactions.')).toBeTruthy();
    expect(screen.queryByText('Rent')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalled();
  });

  // Records that loaded once and failed on a refresh are still the
  // household's: they are kept on screen, not withheld.
  it('keeps showing records that loaded before a refresh failed', () => {
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={[{ id: 'm1', display_name: 'Alex' }]}
        loading={false}
        data={{
          categories: [{ id: 'rent', name: 'Rent', kind: 'expense', parent_id: null }],
          budgets: [{ id: 'b1', category_id: 'rent', year: 2026, month: 9, amount: 6000 }],
          transactions: [],
          errors: { transactions: 'network' },
          loaded: { transactions: true, budgets: true, categories: true },
          reload: vi.fn(),
        }}
      />,
    );
    expect(screen.queryByText('Couldn’t load transactions.')).toBeNull();
    expect(screen.getByRole('button', { name: '+ Budget' })).toBeTruthy();
  });
});

// Round 2 of the outside review, E2-2: an editor opened on this month, with no
// month in the address, followed the page's "today". Left open past midnight
// at a month's end, it saved into the next month.
describe('Budget: an open editor keeps its month', () => {
  beforeEach(() => {
    upserts.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves into the month it was opened on after the month turns', async () => {
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={[{ id: 'm1', display_name: 'Alex' }]}
        loading={false}
        data={{ categories: [{ id: 'rent', name: 'Rent', kind: 'expense', parent_id: null }], budgets: [], transactions: [], reload: vi.fn().mockResolvedValue(undefined) }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Budget' }));
    const editor = within(screen.getByRole('dialog', { name: 'Set budget' }));
    fireEvent.change(editor.getByLabelText('Monthly limit'), { target: { value: '500' } });
    fireEvent.click(editor.getByRole('button', { name: 'Rent' }));
    // A day at a time: the page sets its clock for each midnight only once
    // the one before has rendered.
    for (let day = 0; day < 2; day += 1) {
      act(() => {
        vi.advanceTimersByTime(24 * 3600 * 1000);
      });
    }
    // The page has moved on to October; the open editor has not.
    expect(screen.getByText('Nothing budgeted for Oct 2026 yet.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(editor.getByRole('button', { name: 'Save' }));
    });
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toEqual([expect.objectContaining({ category_id: 'rent', year: 2026, month: 9, amount: 500 })]);
  });
});

// A payment covering two months (a rent cheque for two) counts half in each:
// its month is not twice over its budget and the next is not empty.
describe('Budget: a payment covering several months', () => {
  const CATS = [{ id: 'rent', name: 'Rent', kind: 'expense', parent_id: null }];
  const cheque = { id: 'r1', amount: -11700, kind: 'expense', occurred_at: '2026-09-01', is_shared: true, category_id: 'rent', merchant: 'House Rent', covers_months: 2 };
  const budgetFor = (month) => ({ id: `b${month}`, category_id: 'rent', year: 2026, month, amount: 5850 });
  const render = (month) =>
    renderBare(
      <MemoryRouter initialEntries={[`/money?tab=budget&month=2026-${String(month).padStart(2, '0')}`]}>
        <Budget household={{ id: 'h' }} me={{ id: 'm1' }} members={MEMBERS} loading={false} data={{ transactions: [cheque], categories: CATS, budgets: [budgetFor(9), budgetFor(10)], reload: vi.fn() }} />
      </MemoryRouter>,
    );

  it('counts half in the month it was paid, and the other half the next month', () => {
    vi.setSystemTime(new Date(2026, 9, 5));
    const first = render(9);
    expect(screen.getByRole('region', { name: 'Spent of budget' }).textContent).toMatch(/5,850\s*of 5,850/);
    first.unmount();
    render(10);
    expect(screen.getByRole('region', { name: 'Spent of budget' }).textContent).toMatch(/5,850\s*of 5,850/);
  });
});

// docs/decisions.md, "Budget says what is safe to spend".
describe('Budget: the month’s outlook, track record and what is not budgeted', () => {
  const CATS = [
    { id: 'home', name: 'Home', kind: 'expense', parent_id: null },
    { id: 'rent', name: 'Rent', kind: 'expense', parent_id: 'home' },
    { id: 'food', name: 'Food', kind: 'expense', parent_id: null },
    { id: 'fun', name: 'Going out', kind: 'expense', parent_id: null },
  ];
  const tx = (id, category_id, amount, occurred_at) => ({ id, category_id, amount, kind: 'expense', occurred_at, is_shared: true });
  const render = () =>
    renderScreen(
      <Budget
        household={{ id: 'h' }}
        me={{ id: 'm1' }}
        members={[{ id: 'm1', display_name: 'Alex' }]}
        loading={false}
        data={{
          categories: CATS,
          budgets: [
            { id: 'b1', category_id: 'home', year: 2026, month: 11, amount: 6000 },
            { id: 'b2', category_id: 'food', year: 2026, month: 11, amount: 2000 },
            { id: 'b3', category_id: 'home', year: 2026, month: 10, amount: 6000 },
            { id: 'b4', category_id: 'food', year: 2026, month: 10, amount: 2000 },
          ],
          transactions: [
            tx('r10', 'rent', -5000, '2026-10-01'),
            tx('f10', 'food', -2500, '2026-10-10'),
            tx('g10', 'fun', -800, '2026-10-12'),
            tx('g09', 'fun', -400, '2026-09-12'),
            tx('r11', 'rent', -5000, '2026-11-01'),
            tx('f11', 'food', -800, '2026-11-08'),
          ],
          recurring: [
            { id: 'rc1', name: 'Rent', category_id: 'rent', amount: -5000, cadence: 'monthly', next_due_date: '2026-01-01', is_shared: true },
            { id: 'rc2', name: 'Internet', category_id: 'home', amount: -400, cadence: 'monthly', next_due_date: '2026-01-25', is_shared: true },
          ],
          reload: vi.fn().mockResolvedValue(undefined),
        }}
      />,
    );

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 16, 12));
    upserts.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives what is left, safe a day after the bills to come, and the month-end forecast', () => {
    render();
    const hero = screen.getByRole('region', { name: 'Spent of budget' });
    const fig = (label) => within(hero).getByText(label, { selector: 'dt' }).closest('div').textContent;
    // 8,000 budgeted, 5,800 spent: 2,200 left over 15 days; 400 of internet to come.
    expect(fig('Left')).toMatch(/2,200.*15 days to go/);
    expect(fig('Safe a day')).toMatch(/120.*after 400 of bills to come \(Internet\)/);
    // 800 day to day in 16 days, carried 14 more: 5,800 + 400 + 700.
    expect(fig('Month-end forecast')).toMatch(/6,900.*1,100 under the budget/);
  });

  it('lists the months before with a budget and how each went', () => {
    render();
    const card = screen.getByRole('region', { name: 'Track record' });
    expect(card.textContent).toMatch(/Within budget in 1 of 1 month/);
    expect(within(card).getAllByRole('row')[1].textContent).toMatch(/Oct 2026\s*7,500\s*8,000\s*500 under/);
  });

  it('offers a budget at the usual month for spending with none', async () => {
    render();
    const card = screen.getByRole('region', { name: 'Not budgeted yet' });
    expect(within(card).getAllByRole('row')[1].textContent).toMatch(/Going out\s*600\s*0/);
    await act(async () => {
      fireEvent.click(within(card).getByRole('button', { name: 'Budget Going out' }));
    });
    const dialog = screen.getByRole('dialog', { name: 'Set budget' });
    expect(within(dialog).getByDisplayValue('600')).toBeTruthy();
  });
});

// A new year began with no budget at all, and every limit to type again.
describe('Budget: a month with none', () => {
  const CATS = [{ id: 'food', name: 'Food', kind: 'expense', parent_id: null }];
  const draw = (budgets, reload = vi.fn(async () => {})) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 1, 9));
    renderScreen(<Budget household={{ id: 'h' }} me={{ id: 'm1' }} members={[{ id: 'm1', display_name: 'Alex' }]} loading={false} data={{ categories: CATS, budgets, transactions: [], accounts: [], recurring: [], errors: {}, loaded: {}, reload }} />);
    return reload;
  };
  afterEach(() => vi.useRealTimers());
  it('carries the last month’s limits over in one click', async () => {
    upserts.length = 0;
    const reload = draw([{ id: 'b', household_id: 'h', category_id: 'food', year: 2026, month: 12, amount: 900, alerts_enabled: true }]);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Use December’s budget' })));
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toHaveLength(12);
    expect(upserts[0][0]).toEqual({ household_id: 'h', category_id: 'food', year: 2027, month: 1, amount: 900, alerts_enabled: true });
    expect(reload).toHaveBeenCalled();
  });
  it('offers nothing to carry when there is none', () => {
    draw([]);
    expect(screen.getByText('No budget set')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /budget$/ , hidden: false })?.textContent).not.toMatch(/^Use/);
  });
});
