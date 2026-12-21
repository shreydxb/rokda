import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { act } from 'react';
import { renderScreen } from '../../test/renderScreen';

// A refund is linked to its purchase through link_refund(), after the refund
// is saved, and unlinked through unlink_refund(), or with the record's own
// write (update_transaction) when its type changes; these check the editor
// offers the right purchases and calls each with the right records.
const rpcs = [];
const updates = [];
let inserts = 0;
// Database functions that fail once, as a dropped connection would.
const failing = new Set();
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    rpc: (name, args) => {
      rpcs.push({ name, args });
      if (name === 'update_transaction') updates.push(args.p_row);
      if (failing.delete(name)) return Promise.resolve({ error: { message: 'the connection dropped' } });
      return Promise.resolve({ error: null });
    },
    from: () => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [] }) }) }),
      insert: () => {
        inserts += 1;
        return Promise.resolve({ error: null });
      },
    }),
  },
}));

const { default: TransactionEditor } = await import('./TransactionEditor');
// The editor names a new record when it opens, and inserts it under that id
// without reading it back (SHR-431).
vi.spyOn(crypto, 'randomUUID').mockReturnValue('new-refund');

const ACCOUNTS = [
  { id: 'card', name: 'Bank card', type: 'credit_card', archived_at: null, is_shared: true },
  { id: 'current', name: 'Current account', type: 'checking', archived_at: null, is_shared: true },
];
const today = new Date();
const daysAgo = (n) => {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const purchase = { id: 'p', account_id: 'card', amount: -200, kind: 'expense', merchant: 'Shop', category_id: null, occurred_at: daysAgo(10), is_shared: true };
const elsewhere = { id: 'x', account_id: 'current', amount: -200, kind: 'expense', merchant: 'Cafe', category_id: null, occurred_at: daysAgo(5), is_shared: true };

function editor(props) {
  return renderScreen(
    <TransactionEditor householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[purchase, elsewhere]} onClose={() => {}} onSaved={() => {}} {...props} />,
  );
}

beforeEach(() => {
  rpcs.length = 0;
  updates.length = 0;
  inserts = 0;
  failing.clear();
});

describe('refund linking in the editor', () => {
  it('offers purchases from the same shop or card, and links the chosen one once the refund is saved', async () => {
    editor({ tx: null, initial: { type: 'refund' } });
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '50' } });
    fireEvent.change(screen.getByPlaceholderText('Type a merchant name'), { target: { value: 'SHOP' } });
    const group = screen.getByRole('group', { name: 'Refund for' });
    expect(within(group).queryByText('Cafe')).toBeNull();
    fireEvent.click(within(group).getByRole('button', { name: /Shop/ }));
    expect(within(group).getByRole('button', { name: /Shop/ }).getAttribute('aria-pressed')).toBe('true');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transaction' })));
    expect(rpcs).toEqual([{ name: 'link_refund', args: { p_purchase_id: 'p', p_refund_id: 'new-refund' } }]);
  });

  // The outside review, E-02, and the fresh review of it: a link that fails
  // after the refund is saved is tried again on its own record, which takes
  // what the form says now; the refund is never added twice.
  it('a link that failed after the refund was saved is tried again on that refund', async () => {
    editor({ tx: null, initial: { type: 'refund' } });
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '50' } });
    fireEvent.change(screen.getByPlaceholderText('Type a merchant name'), { target: { value: 'SHOP' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Refund for' })).getByRole('button', { name: /Shop/ }));
    failing.add('link_refund');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transaction' })));
    expect(screen.getByText(/^Saved, but not linked to the purchase/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transaction' })));
    expect(inserts).toBe(1);
    expect(updates).toHaveLength(1);
    expect(rpcs.filter((r) => r.name === 'link_refund').map((r) => r.args.p_refund_id)).toEqual(['new-refund', 'new-refund']);
  });

  it('saves a refund without a purchase when none is chosen', async () => {
    editor({ tx: null, initial: { type: 'refund' } });
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '50' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add transaction' })));
    expect(rpcs).toEqual([]);
  });

  const refund = { id: 'r', account_id: 'card', amount: 50, kind: 'refund', merchant: 'Shop', category_id: null, occurred_at: daysAgo(2), is_shared: true };
  const links = [{ id: 'link-1', kind: 'refund', from_transaction_id: 'p', to_transaction_id: 'r' }];

  it('shows a linked refund’s purchase, and unlinks it after asking', async () => {
    editor({ tx: refund, allTransactions: [purchase, refund], links });
    const group = screen.getByRole('group', { name: 'Refund for' });
    expect(within(group).getByText('Shop')).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Unlink' }));
    expect(rpcs).toEqual([]);
    await act(async () => fireEvent.click(within(group).getByRole('button', { name: 'Unlink it?' })));
    expect(rpcs).toEqual([{ name: 'unlink_refund', args: { p_link_id: 'link-1' } }]);
  });

  it('files a linked refund under its purchase, and never sends a category of its own', async () => {
    editor({ tx: { ...refund, category_id: 'groceries' }, allTransactions: [purchase, refund], links, categories: [{ id: 'groceries', name: 'Groceries', kind: 'expense' }] });
    expect(screen.getByText('Follows the purchase it refunds. Unlink it to file it elsewhere.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Split across categories' })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(updates[0]).not.toHaveProperty('category_id');
    expect(updates[0]).toMatchObject({ amount: 50, kind: 'refund' });
  });

  // QA regression check, 17 October: the editor held a linked split refund's
  // old lines to its new amount ("still to allocate") with no way to change
  // them, so its amount couldn't be edited at all.
  it.each([
    ['raises', '80'],
    ['lowers', '20'],
  ])('%s a linked split refund’s amount and leaves its lines to the purchase', async (_, amount) => {
    const splitRefund = { ...refund, is_split: true, transaction_splits: [{ category_id: 'groceries', amount: 37.5 }, { category_id: 'dining', amount: 12.5 }] };
    const onSaved = vi.fn();
    editor({ tx: splitRefund, allTransactions: [purchase, splitRefund], links, onSaved, categories: [{ id: 'groceries', name: 'Groceries', kind: 'expense' }, { id: 'dining', name: 'Dining', kind: 'expense' }] });
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: amount } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ amount: Number(amount), kind: 'refund' });
    expect(updates[0]).not.toHaveProperty('category_id');
    expect(rpcs.map((r) => r.name)).not.toContain('split_transaction');
    expect(rpcs.map((r) => r.name)).not.toContain('unlink_refund');
    expect(rpcs.find((r) => r.name === 'update_transaction').args).toMatchObject({ p_unlink_id: null, p_unsplit: false });
    expect(onSaved).toHaveBeenCalled();
  });

  // SHR-434: with the record's write, so a refused write keeps the link.
  it('unlinks a refund with its write when it is changed to another type', async () => {
    editor({ tx: refund, allTransactions: [purchase, refund], links });
    fireEvent.click(screen.getByRole('button', { name: 'Income' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(rpcs).toEqual([{ name: 'update_transaction', args: expect.objectContaining({ p_id: refund.id, p_unlink_id: 'link-1', p_row: expect.objectContaining({ kind: 'income' }) }) }]);
  });

  it('a refused change of type keeps the link, and saving again sends it with the write', async () => {
    failing.add('update_transaction');
    editor({ tx: refund, allTransactions: [purchase, refund], links });
    fireEvent.click(screen.getByRole('button', { name: 'Income' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(screen.getByRole('alert').textContent).toBe('the connection dropped');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rpcs.map((r) => [r.name, r.args.p_unlink_id])).toEqual([
      ['update_transaction', 'link-1'],
      ['update_transaction', 'link-1'],
    ]);
  });

  it('lists a purchase’s refunds', () => {
    editor({ tx: purchase, allTransactions: [purchase, refund], links });
    const group = screen.getByRole('group', { name: 'Refunded' });
    expect(within(group).getByText('+50')).toBeTruthy();
  });
});
