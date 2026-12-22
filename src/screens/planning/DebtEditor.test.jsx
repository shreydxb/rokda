import { beforeEach, describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { screen, fireEvent, waitFor } from '@testing-library/dom';
import { renderScreen } from '../../test/renderScreen';
import DebtEditor from './DebtEditor';

// Every write the editor makes, in order. A save is one call, save_debt
// (SHR-434), recorded with its arguments by name. `failDebt` refuses the
// next save; `moved` answers that the account's balance changed after the
// editor opened, so nothing was written.
const calls = vi.hoisted(() => ({ writes: [], failDebt: false, moved: false }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    rpc: async (name, args) => {
      calls.writes.push({ rpc: name, debtId: args.p_debt_id, newDebtId: args.p_new_debt_id, debt: args.p_debt, newAccount: args.p_new_account, balance: args.p_balance, openedBalance: args.p_opened_balance });
      if (calls.failDebt) {
        const error = calls.failDebt === true ? { message: 'debt refused' } : calls.failDebt;
        calls.failDebt = false;
        return { data: null, error };
      }
      return { data: !calls.moved, error: null };
    },
    from: (table) => ({
      delete: () => ({
        eq: async (column, value) => {
          calls.writes.push({ table, op: 'delete', id: value });
          return { error: null };
        },
      }),
    }),
  },
}));

const MEMBERS = [{ id: 'm1', display_name: 'Alex' }];
const LOAN = { id: 'loan', name: 'Car loan', type: 'loan', currency: 'AED', balance: 38000, balance_aed: 38000, is_shared: true, owner_member_id: null, archived_at: null };
const SAVINGS = { id: 'sav', name: 'FAB', type: 'checking', currency: 'AED', balance: 5000, is_shared: true, archived_at: null };

function renderEditor(props = {}) {
  const onSaved = vi.fn();
  renderScreen(<DebtEditor householdId="h" members={MEMBERS} accounts={[LOAN, SAVINGS]} debts={[]} onClose={vi.fn()} onSaved={onSaved} {...props} />);
  return { onSaved };
}

const type = (label, value) => fireEvent.change(label, { target: { value } });
const field = (text) => screen.getByText(text).parentElement.querySelector('input');
const options = () => [...screen.getByLabelText('Account').querySelectorAll('option')].map((o) => o.textContent);

beforeEach(() => {
  calls.writes.length = 0;
  calls.failDebt = false;
  calls.moved = false;
});

function fillTerms(apr = '3.5', minimum = '2193') {
  type(field('APR (%/yr)'), apr);
  type(field('Minimum (AED/mo)'), minimum);
}

// save_debt saves the whole debt and refuses one missing a field. Read as it
// is sent: a field set to undefined is dropped on the way.
const DEBT_FIELDS = ['account_id', 'apr_pct', 'balance', 'household_id', 'is_shared', 'minimum_payment', 'name', 'note', 'original_amount', 'owner_member_id', 'payment_category_id'];
const sentFields = (write) => Object.keys(JSON.parse(JSON.stringify(write.debt))).sort();

describe('DebtEditor: where the balance lives', () => {
  it('offers to create a loan account, the open loan and card accounts, or none', () => {
    renderEditor();
    expect(options()).toEqual(['Create a loan account', 'Car loan (loan)', 'Not linked: not in net worth']);
  });

  it('creates the loan account with the debt, so net worth counts it', async () => {
    const { onSaved } = renderEditor();
    type(screen.getByLabelText('Balance owed'), '40000');
    type(field('Name'), 'Car loan');
    fillTerms();
    fireEvent.click(screen.getByText('Add debt'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    // The database makes the account from the debt's name, balance and owner.
    expect(calls.writes).toEqual([
      { rpc: 'save_debt', debtId: null, newDebtId: expect.stringMatching(/^[0-9a-f-]{36}$/), debt: expect.objectContaining({ household_id: 'h', name: 'Car loan', balance: 40000, is_shared: true, account_id: null }), newAccount: true, balance: null, openedBalance: null },
    ]);
    expect(sentFields(calls.writes[0])).toEqual(DEBT_FIELDS);
  });

  // SHR-434: the account and the debt are one write, so a refused debt
  // leaves no account to clear up, and saving again makes both.
  it('makes the account and the debt again when the first try was refused', async () => {
    calls.failDebt = true;
    const { onSaved } = renderEditor();
    type(screen.getByLabelText('Balance owed'), '40000');
    type(field('Name'), 'Car loan');
    fillTerms();
    fireEvent.click(screen.getByText('Add debt'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('debt refused'));
    fireEvent.click(screen.getByText('Add debt'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes.map((w) => [w.rpc, w.newAccount])).toEqual([
      ['save_debt', true],
      ['save_debt', true],
    ]);
  });

  // SHR-457: the first save went through and its answer was lost. The same
  // name on both lets save_debt find the debt it already added.
  it('names a new debt once, so saving again after a lost answer sends the same one', async () => {
    calls.failDebt = { message: 'Failed to fetch' };
    const { onSaved } = renderEditor();
    type(screen.getByLabelText('Balance owed'), '40000');
    type(field('Name'), 'Car loan');
    fillTerms();
    fireEvent.click(screen.getByText('Add debt'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Failed to fetch'));
    type(field('Name'), 'Car loan 2');
    fireEvent.click(screen.getByText('Add debt'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [first, second] = calls.writes;
    expect(first.newDebtId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.newDebtId).toBe(first.newDebtId);
    expect(second.debt.name).toBe('Car loan 2');
  });

  // The page can reload under the open drawer and bring the saved debt in.
  it('still offers the account its own lost save linked', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce('new-debt');
    renderEditor({ debts: [{ id: 'new-debt', account_id: 'loan' }] });
    expect(options()).toContain('Car loan (loan)');
  });

  it('sends every field for a linked debt and for one in another currency', async () => {
    const debt = { id: 'd1', name: 'Car loan', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: 'loan' };
    for (const account of [LOAN, { ...LOAN, currency: 'INR', balance: 900000, balance_aed: 38000 }]) {
      calls.writes.length = 0;
      const onSaved = vi.fn();
      const { unmount } = renderScreen(<DebtEditor householdId="h" members={MEMBERS} accounts={[account]} debt={debt} debts={[debt]} onClose={vi.fn()} onSaved={onSaved} />);
      fireEvent.click(screen.getByText('Save changes'));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(sentFields(calls.writes[0])).toEqual(DEBT_FIELDS);
      unmount();
    }
  });

  it('takes a linked account\'s balance, and writes a new one back to it', async () => {
    const debt = { id: 'd1', name: 'Car loan', note: '', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: 'loan' };
    const { onSaved } = renderEditor({ debt, debts: [debt] });
    expect(screen.getByLabelText('Balance owed').value).toBe('38000');
    expect(options()).toEqual(['Car loan (loan)', 'Not linked: not in net worth']);
    type(screen.getByLabelText('Balance owed'), '36000');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes).toEqual([
      { rpc: 'save_debt', debtId: 'd1', newDebtId: null, debt: expect.objectContaining({ balance: 36000, account_id: 'loan' }), newAccount: false, balance: 36000, openedBalance: 38000 },
    ]);
  });

  it('links an existing debt to an account without touching the account', async () => {
    const debt = { id: 'd1', name: 'Car loan', note: '', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: null };
    const { onSaved } = renderEditor({ debt, debts: [debt] });
    expect(screen.getByLabelText('Account').value).toBe('');
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'loan' } });
    expect(screen.getByLabelText('Balance owed').value).toBe('38000');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes).toEqual([{ rpc: 'save_debt', debtId: 'd1', newDebtId: null, debt: expect.objectContaining({ balance: 38000, account_id: 'loan' }), newAccount: false, balance: null, openedBalance: null }]);
  });

  it('does not offer an account another debt already plans for', () => {
    renderEditor({ debts: [{ id: 'other', account_id: 'loan' }] });
    expect(options()).toEqual(['Create a loan account', 'Not linked: not in net worth']);
  });
});

// A blank rate or minimum was saved as 0, and Debt payoff then called both
// known (Planning audit, 0b-C).
describe('DebtEditor: the rate and the minimum', () => {
  it('needs both, marks each field, and saves nothing until they are entered', () => {
    renderEditor();
    type(screen.getByLabelText('Balance owed'), '40000');
    type(field('Name'), 'Car loan');
    fireEvent.click(screen.getByText('Add debt'));
    expect(screen.getByRole('alert').textContent).toBe('Fix the marked field to save.');
    expect(field('APR (%/yr)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter the rate, 0 if it has none.')).toBeTruthy();
    expect(screen.getByText('Enter the minimum payment, 0 if there is none.')).toBeTruthy();
    expect(document.activeElement).toBe(field('APR (%/yr)'));
    expect(calls.writes).toEqual([]);
  });

  it('refuses a negative minimum and a rate above 100%', () => {
    renderEditor();
    type(screen.getByLabelText('Balance owed'), '40000');
    type(field('Name'), 'Car loan');
    fillTerms('120', '-5');
    fireEvent.click(screen.getByText('Add debt'));
    expect(screen.getByText('A rate between 0% and 100%.')).toBeTruthy();
    expect(screen.getByText('A minimum of zero or more.')).toBeTruthy();
    expect(calls.writes).toEqual([]);
  });

  it('saves a 0% loan with no minimum when 0 is what was entered', async () => {
    const { onSaved } = renderEditor();
    type(screen.getByLabelText('Balance owed'), '6000');
    type(field('Name'), 'Family loan');
    fillTerms('0', '0');
    fireEvent.click(screen.getByText('Add debt'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes.at(-1)).toMatchObject({ rpc: 'save_debt', debtId: null, debt: { apr_pct: 0, minimum_payment: 0 } });
  });
});

// The form's balance is fixed when the editor opens, while accounts reload
// under it; a save once wrote the opening balance back over a newer one
// (Planning audit, 0b-C).
describe('DebtEditor: a balance changed while it is open', () => {
  const debt = { id: 'd1', name: 'Car loan', note: '', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: 'loan' };

  it('leaves the account alone when no new balance was typed', async () => {
    const onSaved = vi.fn();
    // Accounts reloading under the open editor, with the card paid down elsewhere.
    function Reloading() {
      const [accounts, setAccounts] = useState([LOAN, SAVINGS]);
      return (
        <>
          <button type="button" onClick={() => setAccounts([{ ...LOAN, balance: 35000, balance_aed: 35000 }, SAVINGS])}>
            Accounts reload
          </button>
          <DebtEditor householdId="h" members={MEMBERS} debt={debt} debts={[debt]} accounts={accounts} onClose={vi.fn()} onSaved={onSaved} />
        </>
      );
    }
    renderScreen(<Reloading />);
    fireEvent.click(screen.getByText('Accounts reload'));
    type(field('APR (%/yr)'), '3.9');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes).toEqual([{ rpc: 'save_debt', debtId: 'd1', newDebtId: null, debt: expect.objectContaining({ apr_pct: 3.9, balance: 35000 }), newAccount: false, balance: null, openedBalance: null }]);
  });

  it('writes a typed balance only over the one it showed, and says so when that had changed', async () => {
    calls.moved = true;
    const { onSaved } = renderEditor({ debt, debts: [debt] });
    type(screen.getByLabelText('Balance owed'), '36000');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe("Car loan's balance was changed after you opened this, so neither it nor the debt was saved. Cancel and open the debt again to see the new balance."));
    expect(calls.writes).toEqual([{ rpc: 'save_debt', debtId: 'd1', newDebtId: null, debt: expect.objectContaining({ balance: 36000 }), newAccount: false, balance: 36000, openedBalance: 38000 }]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  // SHR-434: the balance was written before the terms, so refused terms
  // left the new balance, and saving again found its own write in the way.
  it('saves a new balance and refused terms again from the same drawer, over the balance it showed', async () => {
    calls.failDebt = true;
    const { onSaved } = renderEditor({ debt, debts: [debt] });
    type(screen.getByLabelText('Balance owed'), '36000');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('debt refused'));
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes.map((w) => [w.balance, w.openedBalance])).toEqual([
      [36000, 38000],
      [36000, 38000],
    ]);
  });
});

// SHR-457: the first try may have written its balance, so typing the opening
// one again is a change too. Left out, the save passed and the account kept
// the first try's figure.
describe('DebtEditor: a balance put back after a lost answer', () => {
  it('sends the opening balance, so the database can refuse it', async () => {
    calls.failDebt = { message: 'Failed to fetch' };
    const debt = { id: 'd1', name: 'Car loan', note: '', balance: 38000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: 'loan' };
    renderEditor({ debt, debts: [debt] });
    type(screen.getByLabelText('Balance owed'), '36000');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Failed to fetch'));
    calls.moved = true;
    type(screen.getByLabelText('Balance owed'), '38000');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/balance was changed after you opened this/));
    expect(calls.writes.map((w) => [w.balance, w.openedBalance])).toEqual([
      [36000, 38000],
      [38000, 38000],
    ]);
  });

  it('puts a card\'s credit back as it was, not as the 0 the form shows', async () => {
    calls.failDebt = { message: 'Failed to fetch' };
    const card = { ...LOAN, id: 'card', name: 'Bank card', type: 'credit_card', balance: -200, balance_aed: -200 };
    const debt = { id: 'd1', name: 'Card plan', note: '', balance: 0, apr_pct: 3.5, minimum_payment: 100, is_shared: true, account_id: 'card' };
    const { onSaved } = renderEditor({ debt, debts: [debt], accounts: [card] });
    expect(screen.getByLabelText('Balance owed').value).toBe('0');
    type(screen.getByLabelText('Balance owed'), '100');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Failed to fetch'));
    type(screen.getByLabelText('Balance owed'), '0');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes.map((w) => [w.balance, w.openedBalance])).toEqual([
      [100, -200],
      [-200, -200],
    ]);
  });

  it('remembers each account a balance was sent to', async () => {
    const other = { ...LOAN, id: 'loan2', name: 'Home loan', balance: 90000, balance_aed: 90000 };
    renderEditor({ accounts: [LOAN, other] });
    type(field('Name'), 'Car loan');
    fillTerms();
    const save = async (account, balance) => {
      calls.failDebt = { message: 'Failed to fetch' };
      const sent = calls.writes.length;
      type(screen.getByLabelText('Account'), account);
      if (balance) type(screen.getByLabelText('Balance owed'), balance);
      await waitFor(() => expect(screen.getByText('Add debt').disabled).toBe(false));
      fireEvent.click(screen.getByText('Add debt'));
      await waitFor(() => expect(calls.writes.length).toBe(sent + 1));
    };
    await save('loan', '36000');
    await save('loan2', '80000');
    await save('loan');
    expect(calls.writes.map((w) => [w.balance, w.openedBalance])).toEqual([
      [36000, 38000],
      [80000, 90000],
      [38000, 38000],
    ]);
  });
});

describe('DebtEditor: a debt deleted elsewhere', () => {
  it('says it was not saved, in words, not the database\'s', async () => {
    calls.failDebt = { code: 'P0002', message: 'debt d1 not found' };
    const debt = { id: 'd1', name: 'Car loan', note: '', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: 'loan' };
    const { onSaved } = renderEditor({ debt, debts: [debt] });
    type(field('APR (%/yr)'), '3.9');
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe("This debt wasn't saved: it may have been deleted elsewhere. Close it and open Goals & debts again."));
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('DebtEditor: whose debt it is', () => {
  it('takes a linked debt\'s owner from its account, and says where to change it', async () => {
    const own = { ...LOAN, is_shared: false, owner_member_id: 'm1' };
    const debt = { id: 'd1', name: 'Car loan', note: '', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, owner_member_id: null, account_id: 'loan' };
    const onSaved = vi.fn();
    renderScreen(<DebtEditor householdId="h" members={MEMBERS} accounts={[own, SAVINGS]} debt={debt} debts={[debt]} onClose={vi.fn()} onSaved={onSaved} />);
    expect(screen.getByText('Alex, as Car loan is in Wealth, where its owner is changed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Shared' })).toBeNull();
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes.at(-1)).toMatchObject({ rpc: 'save_debt', debt: { is_shared: false, owner_member_id: 'm1' } });
  });

  it('lets a debt with no account choose its owner', () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Shared' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alex' })).toBeTruthy();
  });
});

// The fresh review of 6b: Escape over a delete waiting to be confirmed
// closed the drawer, where it steps back out of the confirmation.
describe('DebtEditor: Escape over a pending delete', () => {
  it('steps back out of the confirmation, leaving the drawer open', () => {
    const onClose = vi.fn();
    const debt = { id: 'd1', name: 'Car loan', balance: 20000, apr_pct: 6, minimum_payment: 600, account_id: null, is_shared: true, owner_member_id: null, original_amount: null, note: '' };
    renderEditor({ debt, onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Confirm delete?' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });
});

// A debt's payments are the records filed under its payment category, listed
// on its Payments tab.
describe('DebtEditor: payments', () => {
  const EMI = { id: 'emi', name: 'Car EMI', kind: 'expense', parent_id: null };
  const FOOD = { id: 'food', name: 'Food', kind: 'expense', parent_id: null };
  const PAID = [
    { id: 't1', occurred_at: '2026-10-03', amount: -2193, account_id: 'sav', category_id: 'emi', merchant: 'Car EMI' },
    { id: 't2', occurred_at: '2026-11-03', amount: -2193, account_id: 'sav', category_id: 'emi', merchant: 'Car EMI' },
    { id: 't3', occurred_at: '2026-11-04', amount: -40, account_id: 'sav', category_id: 'food', merchant: 'Cafe' },
  ];
  const debtWith = (extra = {}) => ({ id: 'd1', name: 'Car loan', note: '', balance: 40000, apr_pct: 3.5, minimum_payment: 2193, is_shared: true, account_id: 'loan', ...extra });

  // The drawer keeps the tab in the address; here, in state.
  function Tabbed(props) {
    const [tab, setTab] = useState('details');
    return <DebtEditor householdId="h" members={MEMBERS} accounts={[LOAN, SAVINGS]} categories={[EMI, FOOD]} transactions={PAID} onClose={vi.fn()} onSaved={vi.fn()} tab={tab} onTab={setTab} {...props} />;
  }

  it('saves the category its payments are filed under', async () => {
    const debt = debtWith();
    const { onSaved } = renderEditor({ debt, debts: [debt], categories: [EMI, FOOD] });
    fireEvent.change(screen.getByLabelText('Payments filed under'), { target: { value: 'emi' } });
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.writes.at(-1)).toMatchObject({ rpc: 'save_debt', debtId: 'd1', debt: { payment_category_id: 'emi' } });
  });

  it('lists the payments filed under it, newest first, with what was paid', () => {
    const debt = debtWith({ payment_category_id: 'emi' });
    // Its link to Activity needs a router, as the app gives it.
    renderScreen(
      <MemoryRouter>
        <Tabbed debt={debt} debts={[debt]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Payments' }));
    const rows = [...document.querySelectorAll('.gd-pay-table tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent));
    expect(rows).toEqual([
      ['3 Nov 2026', 'FAB', '2,193.00'],
      ['3 Oct 2026', 'FAB', '2,193.00'],
    ]);
    expect(screen.getByText('4,386')).toBeTruthy();
    expect(screen.getByText('2 payments recorded · last 3 Nov 2026')).toBeTruthy();
    expect(screen.getByText(/record starts 3 Oct 2026/)).toBeTruthy();
    expect(screen.getByText(/See them in Activity, under Car EMI/).getAttribute('href')).toBe('/money?tab=activity&who=both&cat=emi&range=all');
  });

  it('asks for the category before it can list anything', () => {
    const debt = debtWith();
    renderScreen(<Tabbed debt={debt} debts={[debt]} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Payments' }));
    expect(screen.getByText('Which category are its payments filed under?')).toBeTruthy();
    fireEvent.click(screen.getByText('Choose on Details'));
    expect(screen.getByLabelText('Payments filed under')).toBeTruthy();
  });

  it('has no Payments tab until the debt is saved', () => {
    renderScreen(<Tabbed debt={null} debts={[]} />);
    expect(screen.queryByRole('tab', { name: 'Payments' })).toBeNull();
  });
});
