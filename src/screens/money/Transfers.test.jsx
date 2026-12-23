import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { act } from 'react';
import { renderScreen } from '../../test/renderScreen';

// Every transfer write goes through a database function that changes both
// sides together; these check the screens call the right one with the right
// sides, and refuse what the database would.
const rpcs = [];
const inserts = [];
// Errors the next database calls answer with, in turn; none left, a call succeeds.
const rpcErrors = [];
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    rpc: (name, args) => {
      rpcs.push({ name, args });
      return Promise.resolve({ error: rpcErrors.shift() ?? null });
    },
    from: (table) => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [] }) }) }),
      insert: (rows) => {
        inserts.push({ table, rows });
        return Promise.resolve({ error: null });
      },
    }),
  },
}));

const { default: TransferEditor } = await import('./TransferEditor');
const { default: TransactionEditor } = await import('./TransactionEditor');

const ACCOUNTS = [
  { id: 'current', name: 'Current account', type: 'checking', archived_at: null, is_shared: true },
  { id: 'card', name: 'Bank card', type: 'credit_card', archived_at: null, is_shared: true },
];

beforeEach(() => {
  rpcs.length = 0;
  inserts.length = 0;
  rpcErrors.length = 0;
});

describe('TransferEditor', () => {
  it('records a new transfer as both sides at once', async () => {
    const onSaved = vi.fn();
    renderScreen(<TransferEditor transfer={null} householdId="hh" accounts={ACCOUNTS} members={[]} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1200' } });
    fireEvent.change(screen.getByLabelText('To account'), { target: { value: 'card' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transfer' })));
    expect(rpcs).toEqual([
      {
        name: 'record_transfer',
        args: expect.objectContaining({ p_household_id: 'hh', p_from_account_id: 'current', p_to_account_id: 'card', p_amount: 1200, p_is_shared: true }),
      },
    ]);
    expect(onSaved).toHaveBeenCalled();
  });

  // SHR-431: a save whose answer is lost leaves the form open. Saving again
  // sends the name the transfer was given when the form opened, so the
  // database finds the first pair rather than recording a second; a new
  // transfer of the same money gets a name of its own.
  it('sends the same name when saved again after a lost answer, and a new one for a new transfer', async () => {
    rpcErrors.push({ message: 'TypeError: Failed to fetch' });
    const onSaved = vi.fn();
    const { unmount } = renderScreen(<TransferEditor transfer={null} householdId="hh" accounts={ACCOUNTS} members={[]} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1200' } });
    fireEvent.change(screen.getByLabelText('To account'), { target: { value: 'card' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transfer' })));
    expect(screen.getByRole('alert').textContent).toBe('TypeError: Failed to fetch');
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1250' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transfer' })));
    expect(onSaved).toHaveBeenCalled();
    const [first, again] = rpcs.map((r) => r.args);
    expect(first.p_transfer_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(again).toMatchObject({ p_transfer_id: first.p_transfer_id, p_amount: 1250 });
    unmount();

    renderScreen(<TransferEditor transfer={null} householdId="hh" accounts={ACCOUNTS} members={[]} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1250' } });
    fireEvent.change(screen.getByLabelText('To account'), { target: { value: 'card' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transfer' })));
    expect(rpcs).toHaveLength(3);
    expect(rpcs[2].args.p_transfer_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rpcs[2].args.p_transfer_id).not.toBe(first.p_transfer_id);
  });

  it('refuses a transfer from an account to itself', async () => {
    renderScreen(<TransferEditor transfer={null} householdId="hh" accounts={ACCOUNTS} members={[]} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('To account'), { target: { value: 'current' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transfer' })));
    expect(screen.getByRole('alert').textContent).toBe('Choose two different accounts.');
    expect(rpcs).toEqual([]);
  });

  const existing = {
    link: { id: 'link-1' },
    out: { id: 'o', account_id: 'current', amount: -300, occurred_at: '2026-10-10', note: null, is_shared: true },
    in: { id: 'i', account_id: 'card', amount: 300, occurred_at: '2026-10-10', note: null, is_shared: true },
  };

  it('edits both sides of an existing transfer, and asks before unlinking or deleting', async () => {
    renderScreen(<TransferEditor transfer={existing} householdId="hh" accounts={ACCOUNTS} members={[]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByLabelText('From account').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '320' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs[0]).toEqual({ name: 'update_transfer', args: { p_link_id: 'link-1', p_amount: 320, p_occurred_at: '2026-10-10', p_note: '' } });
    // The database function records nothing, so each side's history is written here.
    expect(inserts).toEqual([
      {
        table: 'transaction_edits',
        rows: [
          { transaction_id: existing.out.id, field: 'amount', old_value: '−300', new_value: '−320' },
          { transaction_id: existing.in.id, field: 'amount', old_value: '+300', new_value: '+320' },
        ],
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(rpcs).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Make two records?' })));
    expect(rpcs[1]).toEqual({ name: 'unlink_transfer', args: { p_link_id: 'link-1' } });
  });
});

describe('TransactionEditor and transfers', () => {
  it('offers to make a record and its other side one transfer, money-out first', async () => {
    const arrival = { id: 'i', account_id: 'card', amount: 1200, kind: 'income', occurred_at: '2026-10-11', merchant: 'Payment received' };
    const payment = { id: 'o', account_id: 'current', amount: -1200, kind: 'expense', occurred_at: '2026-10-10', merchant: 'Card payment', is_shared: true };
    const onSaved = vi.fn();
    renderScreen(
      <TransactionEditor tx={arrival} householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[payment, arrival]} onClose={() => {}} onSaved={onSaved} />,
    );
    expect(screen.getByText('This looks like one side of a transfer')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Make these one transfer' })));
    expect(rpcs).toEqual([{ name: 'link_transfer', args: { p_out_transaction_id: 'o', p_in_transaction_id: 'i' } }]);
    expect(onSaved).toHaveBeenCalled();
  });

  it('offers a switch to a transfer on a new record', () => {
    const onSwitch = vi.fn();
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[]} onClose={() => {}} onSaved={() => {}} onSwitchToTransfer={onSwitch} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(onSwitch).toHaveBeenCalled();
  });
});

// A deposit from a bank account in India into a PPF is in rupees, and a PPF
// takes no more than a lakh and a half in a financial year.
describe('TransferEditor in rupees', () => {
  const RUPEE_ACCOUNTS = [
    { id: 'bank', name: 'India bank', type: 'savings', currency: 'INR', archived_at: null, is_shared: true },
    { id: 'ppf', name: 'PPF', type: 'investment', scheme: 'ppf', currency: 'INR', archived_at: null, is_shared: true },
  ];
  const HOUSEHOLD = { id: 'hh', inr_per_aed: 25 };

  it('takes rupees between two rupee accounts and records both figures', async () => {
    renderScreen(<TransferEditor transfer={null} household={HOUSEHOLD} householdId="hh" accounts={RUPEE_ACCOUNTS} members={[]} initial={{ from: 'bank', to: 'ppf', amount: '50000', occurred_at: '2027-04-01' }} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByText('INR')).toBeTruthy();
    expect(screen.getByText(/^≈ AED 2,000/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transfer' })));
    expect(rpcs[0].args).toMatchObject({ p_from_account_id: 'bank', p_to_account_id: 'ppf', p_amount: 2000, p_currency: 'INR', p_native_amount: 50000, p_occurred_at: '2027-04-01' });
  });

  it("warns when the financial year's deposits would pass the limit", () => {
    const earlier = { id: 'd1', account_id: 'ppf', kind: 'transfer', amount: 4000, currency: 'INR', native_amount: 100000, occurred_at: '2027-05-01' };
    renderScreen(<TransferEditor transfer={null} household={HOUSEHOLD} householdId="hh" accounts={RUPEE_ACCOUNTS} members={[]} transactions={[earlier]} initial={{ from: 'bank', to: 'ppf', amount: '50000', occurred_at: '2027-09-01' }} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.queryByText(/passes the ₹1,50,000/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '60000' } });
    expect(screen.getByText(/PPF has had ₹1,00,000 in 2027–28; with this it passes the ₹1,50,000/)).toBeTruthy();
  });

  // A pair edited in AED counts at the rupees its PPF side keeps, not at
  // today's rate, which would read 1,51,000 here.
  it("counts a joined pair toward the limit at the PPF side's own rupees", () => {
    const earlier = { id: 'd1', account_id: 'ppf', kind: 'transfer', amount: 4000, currency: 'INR', native_amount: 100000, occurred_at: '2027-05-01' };
    const mixed = {
      link: { id: 'link-6' },
      out: { id: 'o6', account_id: 'current', amount: -2000, currency: 'AED', native_amount: null, occurred_at: '2027-06-01', note: null, is_shared: true },
      in: { id: 'i6', account_id: 'ppf', amount: 2000, currency: 'INR', native_amount: 50000, occurred_at: '2027-06-01', note: null, is_shared: true },
    };
    const editor = (inSide) => <TransferEditor transfer={{ ...mixed, in: inSide }} household={{ ...HOUSEHOLD, inr_per_aed: 25.5 }} householdId="hh" accounts={[...ACCOUNTS, ...RUPEE_ACCOUNTS]} members={[]} transactions={[earlier, inSide]} onClose={() => {}} onSaved={() => {}} />;
    const { unmount } = renderScreen(editor(mixed.in));
    expect(screen.queryByText(/passes the ₹1,50,000/)).toBeNull();
    unmount();
    renderScreen(editor({ ...mixed.in, native_amount: 50001 }));
    expect(screen.getByText(/passes the ₹1,50,000/)).toBeTruthy();
  });

  it('edits a rupee transfer in rupees, keeping its AED when the rupees stay', async () => {
    const rupeeTransfer = {
      link: { id: 'link-2' },
      out: { id: 'o2', account_id: 'bank', amount: -2000, currency: 'INR', native_amount: -50000, occurred_at: '2027-04-01', note: null, is_shared: true },
      in: { id: 'i2', account_id: 'ppf', amount: 2000, currency: 'INR', native_amount: 50000, occurred_at: '2027-04-01', note: null, is_shared: true },
    };
    renderScreen(<TransferEditor transfer={rupeeTransfer} household={{ ...HOUSEHOLD, inr_per_aed: 26 }} householdId="hh" accounts={RUPEE_ACCOUNTS} members={[]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByLabelText('Amount').value).toBe('50000');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-04-03' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs[0].args).toMatchObject({ p_link_id: 'link-2', p_amount: 2000, p_occurred_at: '2027-04-03' });
    // Rupees left alone aren't sent, so each side keeps its own.
    expect(rpcs[0].args).not.toHaveProperty('p_native_amount');
  });

  // Two rupee records with the same AED can be joined with different rupees
  // (SHR-447): the money-in side's used to be copied onto the money-out side.
  it('leaves two different rupee figures alone until the amount changes', async () => {
    const uneven = {
      link: { id: 'link-5' },
      out: { id: 'o5', account_id: 'bank', amount: -400, currency: 'INR', native_amount: -10100, occurred_at: '2027-04-01', note: null, is_shared: true },
      in: { id: 'i5', account_id: 'ppf', amount: 400, currency: 'INR', native_amount: 10000, occurred_at: '2027-04-01', note: null, is_shared: true },
    };
    renderScreen(<TransferEditor transfer={uneven} household={HOUSEHOLD} householdId="hh" accounts={RUPEE_ACCOUNTS} members={[]} onClose={() => {}} onSaved={() => {}} />);
    // The amount shown is the money-in side's, so the other's is named.
    expect(screen.getByText(/India bank keeps its INR 10,100 unless you change the amount, which then goes on both/)).toBeTruthy();
    expect(screen.queryByText(/both accounts keep the rupees/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Yearly deposit' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs[0].args).toMatchObject({ p_link_id: 'link-5', p_amount: 400 });
    expect(rpcs[0].args).not.toHaveProperty('p_native_amount');
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12000' } });
    expect(screen.queryByText(/India bank keeps its/)).toBeNull();
    expect(screen.getByText(/both accounts keep the rupees/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs[1].args).toMatchObject({ p_link_id: 'link-5', p_amount: 480, p_native_amount: 12000 });
  });

  // Recorded before transfers kept rupees, or before a rate was set (SHR-417).
  it('edits a transfer recorded in AED between rupee accounts in AED', async () => {
    const aedTransfer = {
      link: { id: 'link-3' },
      out: { id: 'o3', account_id: 'bank', amount: -2000, currency: 'AED', native_amount: null, occurred_at: '2026-10-01', note: null, is_shared: true },
      in: { id: 'i3', account_id: 'ppf', amount: 2000, currency: 'AED', native_amount: null, occurred_at: '2026-10-01', note: null, is_shared: true },
    };
    renderScreen(<TransferEditor transfer={aedTransfer} household={HOUSEHOLD} householdId="hh" accounts={RUPEE_ACCOUNTS} members={[]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByText('AED')).toBeTruthy();
    expect(screen.getByLabelText('Amount').value).toBe('2000');
    expect(screen.queryByText(/^≈ AED/)).toBeNull();
    expect(screen.queryByText(/keeps its/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Yearly deposit' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs[0].args).toMatchObject({ p_link_id: 'link-3', p_amount: 2000, p_note: 'Yearly deposit' });
    expect(rpcs[0].args).not.toHaveProperty('p_native_amount');
    expect(inserts).toHaveLength(0);
  });

  // "Make these one transfer" can join an AED record to a rupee one; rupees
  // can't be written on the AED side, so the pair is edited in AED.
  it('edits a transfer with one side in AED in AED', async () => {
    const mixed = {
      link: { id: 'link-4' },
      out: { id: 'o4', account_id: 'current', amount: -2000, currency: 'AED', native_amount: null, occurred_at: '2026-10-01', note: null, is_shared: true },
      in: { id: 'i4', account_id: 'bank', amount: 2000, currency: 'INR', native_amount: 50000, occurred_at: '2026-10-01', note: null, is_shared: true },
    };
    renderScreen(<TransferEditor transfer={mixed} household={HOUSEHOLD} householdId="hh" accounts={[...ACCOUNTS, ...RUPEE_ACCOUNTS]} members={[]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByLabelText('Amount').value).toBe('2000');
    // The rupee side's figure stays, and the editor says so (SHR-447).
    expect(screen.getByText(/India bank keeps its INR 50,000.*unlink the two, edit that record and make them one transfer again/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '2100' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs[0].args).toMatchObject({ p_link_id: 'link-4', p_amount: 2100 });
    expect(rpcs[0].args).not.toHaveProperty('p_native_amount');
  });
});
