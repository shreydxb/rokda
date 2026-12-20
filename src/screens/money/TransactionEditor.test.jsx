import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, cleanup } from '@testing-library/react';
import { act } from 'react';
import { renderScreen } from '../../test/renderScreen';

// `insertErrors` answers the inserts in turn; none left, an insert succeeds.
// `updateError` answers the record's write (update_transaction).
const calls = { inserts: [], updates: [], updateError: null, insertErrors: [] };
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    rpc: (name, args) => {
      if (name !== 'update_transaction') return Promise.resolve({ data: null, error: null });
      calls.updates.push(args.p_row);
      return Promise.resolve({ data: null, error: calls.updateError });
    },
    from: () => ({
      insert: (payload) => {
        calls.inserts.push(payload);
        return Promise.resolve({ error: calls.insertErrors.shift() ?? null });
      },
      // SHR-235: edit history is fetched on mount for an existing
      // transaction. No history rows are needed for these SHR-252 cases,
      // so this just resolves empty rather than exercising a real fetch.
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({ data: [] }),
        }),
      }),
    }),
  },
}));

const { default: TransactionEditor } = await import('./TransactionEditor');

const ACCOUNTS = [{ id: 'acc-1', name: 'ENBD Noon', type: 'credit_card', archived_at: null, is_shared: true }];

beforeEach(() => {
  calls.inserts.length = 0;
  calls.updates.length = 0;
  calls.updateError = null;
  calls.insertErrors = [];
});

// SHR-252 (762a6c4 recheck): the manual editor never offered "Refund" and
// never persisted `kind` at all — a manual income insert relied on the
// database default (kind='expense'), and editing an existing refund
// initialised the type toggle from its sign, showing it as "Income".
describe('SHR-252: the manual transaction editor persists kind explicitly', () => {
  it('saves a new refund with a positive amount and kind=refund', async () => {
    renderScreen(
      <TransactionEditor
        tx={null}
        householdId="hh"
        accounts={ACCOUNTS}
        categories={[]}
        members={[]}
        allTransactions={[]}
        onClose={() => {}}
        onSaved={async () => {}}
        onOpenOther={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Refund' }));
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '75' } });
    fireEvent.change(document.querySelector('.te-fieldgrid select'), { target: { value: 'acc-1' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });

    expect(calls.inserts).toHaveLength(1);
    expect(calls.inserts[0]).toMatchObject({ amount: 75, kind: 'refund' });
    cleanup();
  });

  it('saves a manual income entry with kind=income, not relying on a database default', async () => {
    renderScreen(
      <TransactionEditor
        tx={null}
        householdId="hh"
        accounts={ACCOUNTS}
        categories={[]}
        members={[]}
        allTransactions={[]}
        onClose={() => {}}
        onSaved={async () => {}}
        onOpenOther={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Income' }));
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '500' } });
    fireEvent.change(document.querySelector('.te-fieldgrid select'), { target: { value: 'acc-1' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });

    expect(calls.inserts[0]).toMatchObject({ amount: 500, kind: 'income' });
    cleanup();
  });

  it('initialises an existing refund as Refund, not Income', () => {
    const tx = {
      id: 't1',
      amount: 100,
      kind: 'refund',
      merchant: 'Amazon',
      occurred_at: '2026-08-06',
      account_id: 'acc-1',
      category_id: null,
      is_shared: true,
    };
    renderScreen(
      <TransactionEditor
        tx={tx}
        householdId="hh"
        accounts={ACCOUNTS}
        categories={[]}
        members={[]}
        allTransactions={[]}
        onClose={() => {}}
        onSaved={async () => {}}
        onOpenOther={null}
      />,
    );
    expect(screen.getByRole('button', { name: 'Refund' }).dataset.active).toBe('true');
    expect(screen.getByRole('button', { name: 'Income' }).dataset.active).toBe('false');
    cleanup();
  });

  it('changing an existing refund to Income persists the new kind and sign', async () => {
    const tx = {
      id: 't1',
      amount: 100,
      kind: 'refund',
      merchant: 'Amazon',
      occurred_at: '2026-08-06',
      account_id: 'acc-1',
      category_id: null,
      is_shared: true,
    };
    renderScreen(
      <TransactionEditor
        tx={tx}
        householdId="hh"
        accounts={ACCOUNTS}
        categories={[]}
        members={[]}
        allTransactions={[]}
        onClose={() => {}}
        onSaved={async () => {}}
        onOpenOther={null}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Income' }));
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.updates).toHaveLength(1);
    expect(calls.updates[0]).toMatchObject({ amount: 100, kind: 'income' });
  });
});

// QA re-review, 17 October: an update that matched no row (deleted or
// changed elsewhere) returned no error, so the editor closed as if saved.
// The write now says it found no record (SHR-434).
describe('a save that changed no row', () => {
  it('stays open and says the record was not saved', async () => {
    calls.updateError = { code: 'P0002', message: 'transaction t1 not found' };
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const tx = { id: 't1', amount: -50, kind: 'expense', merchant: 'Shop', occurred_at: '2026-08-06', account_id: 'acc-1', category_id: null, is_shared: true };
    renderScreen(<TransactionEditor tx={tx} householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[]} onClose={onClose} onSaved={onSaved} onOpenOther={null} />);
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.updates).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toMatch(/This record wasn't saved/);
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    cleanup();
  });
});

// SHR-431: a save whose answer is lost leaves the editor open. Saving again
// sends the id the record was given when the editor opened, so the database
// finds the first rather than booking a second; a new entry gets its own.
describe('a new record saved again after its answer was lost', () => {
  const open = (onSaved = vi.fn()) =>
    renderScreen(<TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[]} onClose={() => {}} onSaved={onSaved} onOpenOther={null} />);
  const save = async (amount) => {
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: amount } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
  };

  it('is written to the first record, under the same id', async () => {
    calls.insertErrors = [{ message: 'TypeError: Failed to fetch' }, { code: '23505', message: 'duplicate key value violates unique constraint "transactions_pkey"' }];
    const onSaved = vi.fn();
    open(onSaved);
    await save('40');
    expect(screen.getByRole('alert').textContent).toBe('TypeError: Failed to fetch');
    expect(onSaved).not.toHaveBeenCalled();
    await save('45');
    expect(calls.inserts).toHaveLength(2);
    expect(calls.inserts[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls.inserts[1].id).toBe(calls.inserts[0].id);
    expect(calls.updates).toEqual([expect.objectContaining({ amount: -45 })]);
    expect(onSaved).toHaveBeenCalled();
    cleanup();
  });

  it('a new entry for the same payment is a record of its own', async () => {
    open();
    await save('40');
    cleanup();
    open();
    await save('40');
    expect(calls.inserts).toHaveLength(2);
    expect(calls.inserts[1].id).not.toBe(calls.inserts[0].id);
    expect(calls.updates).toEqual([]);
    cleanup();
  });
});

const CATEGORIES = [
  { id: 'util', name: 'Utilities', kind: 'expense', parent_id: null },
  { id: 'dewa', name: 'DEWA', kind: 'expense', parent_id: 'util' },
  { id: 'wifi', name: 'Du Wifi', kind: 'expense', parent_id: 'util' },
  { id: 'groceries', name: 'Groceries', kind: 'expense', parent_id: null },
];

describe('Category picker: two-level dropdown instead of a flat chip wall', () => {
  it('only lists top-level categories in the first dropdown', () => {
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={CATEGORIES} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const [categorySelect] = document.querySelectorAll('.te-fieldgrid')[1].querySelectorAll('select');
    const options = [...categorySelect.options].map((o) => o.textContent);
    expect(options).toEqual(['Uncategorised', 'Utilities', 'Groceries']);
    cleanup();
  });

  it('shows a subcategory dropdown scoped to the chosen main category, and saves the subcategory id', async () => {
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={CATEGORIES} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const fieldgrids = document.querySelectorAll('.te-fieldgrid');
    const categorySelect = fieldgrids[1].querySelectorAll('select')[0];
    fireEvent.change(categorySelect, { target: { value: 'util' } });

    const subSelect = document.querySelectorAll('.te-fieldgrid')[1].querySelectorAll('select')[1];
    // A group is not somewhere a new record goes: a subcategory is chosen.
    expect([...subSelect.options].map((o) => o.textContent)).toEqual(['Choose…', 'DEWA', 'Du Wifi']);
    fireEvent.change(subSelect, { target: { value: 'dewa' } });

    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '250' } });
    fireEvent.change(fieldgrids[0].querySelectorAll('select')[0], { target: { value: 'acc-1' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.inserts[0]).toMatchObject({ category_id: 'dewa' });
    cleanup();
  });
});

describe('Category picker: a group with subcategories needs one of them', () => {
  it('refuses to save a new record under the group itself', async () => {
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={CATEGORIES} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const fieldgrids = document.querySelectorAll('.te-fieldgrid');
    fireEvent.change(fieldgrids[1].querySelectorAll('select')[0], { target: { value: 'util' } });
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '250' } });
    fireEvent.change(fieldgrids[0].querySelectorAll('select')[0], { target: { value: 'acc-1' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.inserts).toHaveLength(0);
    expect(screen.getByText(/Choose a subcategory of Utilities/)).toBeTruthy();
    cleanup();
  });

  it('keeps a record already filed under the group as it is, offering General for it', () => {
    const tx = { id: 't1', amount: -50, account_id: 'acc-1', category_id: 'util', occurred_at: '2026-09-01', merchant: 'Bill', kind: 'expense', is_shared: true };
    renderScreen(
      <TransactionEditor tx={tx} householdId="hh" accounts={ACCOUNTS} categories={CATEGORIES} members={[]} allTransactions={[tx]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const subSelect = document.querySelectorAll('.te-fieldgrid')[1].querySelectorAll('select')[1];
    expect([...subSelect.options].map((o) => o.textContent)).toEqual(['General', 'DEWA', 'Du Wifi']);
    cleanup();
  });
});

describe('Category picker: a savings group pre-filled from a commitment', () => {
  it('says to choose where it was spent, rather than asking for a subcategory it does not offer', async () => {
    const withSavings = [
      ...CATEGORIES,
      { id: 'save', name: 'Savings & Investments', kind: 'expense', parent_id: null, is_savings: true },
      { id: 'annual', name: 'Annual Bills', kind: 'expense', parent_id: 'save', is_savings: true },
    ];
    renderScreen(
      <TransactionEditor tx={null} initial={{ category_id: 'save' }} householdId="hh" accounts={ACCOUNTS} categories={withSavings} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const fieldgrids = document.querySelectorAll('.te-fieldgrid');
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '250' } });
    fireEvent.change(fieldgrids[0].querySelectorAll('select')[0], { target: { value: 'acc-1' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.inserts).toHaveLength(0);
    expect(screen.getByText(/Savings & Investments holds money set aside, not spent/)).toBeTruthy();
    expect(screen.queryByText(/Choose a subcategory/)).toBeNull();
    cleanup();
  });
});

describe('Category picker: savings categories are not somewhere spending goes', () => {
  it('leaves a savings category out of the list', () => {
    const withSavings = [...CATEGORIES, { id: 'save', name: 'Savings & Investments', kind: 'expense', parent_id: null, is_savings: true }];
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={withSavings} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const [categorySelect] = document.querySelectorAll('.te-fieldgrid')[1].querySelectorAll('select');
    expect([...categorySelect.options].map((o) => o.textContent)).toEqual(['Uncategorised', 'Utilities', 'Groceries']);
    cleanup();
  });
});

describe('Currency selector: entering a non-AED amount converts to AED on save', () => {
  it('converts a USD entry to AED using the fixed peg', async () => {
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    fireEvent.change(document.querySelector('.te-hero-currency-select'), { target: { value: 'USD' } });
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '100' } });
    fireEvent.change(document.querySelector('.te-fieldgrid select'), { target: { value: 'acc-1' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.inserts[0].currency).toBe('USD');
    expect(calls.inserts[0].amount).toBeCloseTo(-367.25, 2);
    cleanup();
  });

  it('does not offer INR when the household has no rate set', () => {
    renderScreen(
      <TransactionEditor tx={null} householdId="hh" household={{}} accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} />,
    );
    const options = [...document.querySelector('.te-hero-currency-select').options].map((o) => o.value);
    expect(options).toEqual(['AED', 'USD']);
    cleanup();
  });
});

// QA, 15 Oct: the save treated a refund as positive but the edit history
// diffed it as negative, so saving an untouched refund recorded "+75 → −75".
describe('edit history records what the save changed, refunds included', () => {
  const refund = { id: 't2', amount: 75, kind: 'refund', merchant: 'Shop', occurred_at: '2026-10-01', account_id: 'acc-1', category_id: null, is_shared: true };
  const history = () => calls.inserts.flat().filter((row) => row.transaction_id === 't2');

  function editRefund() {
    renderScreen(
      <TransactionEditor tx={refund} householdId="hh" accounts={ACCOUNTS} categories={[]} members={[]} allTransactions={[]} onClose={() => {}} onSaved={async () => {}} onOpenOther={null} />,
    );
  }

  it('saving an unchanged refund records no change', async () => {
    editRefund();
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(calls.updates[0]).toMatchObject({ amount: 75, kind: 'refund' });
    expect(history()).toEqual([]);
    cleanup();
  });

  it('a refund changed from 75 to 80 records +75 → +80', async () => {
    editRefund();
    fireEvent.change(document.querySelector('.te-hero-input'), { target: { value: '80' } });
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(history()).toEqual([expect.objectContaining({ field: 'amount', old_value: '+75', new_value: '+80' })]);
    cleanup();
  });

  it('a refund turned into income records the change of type', async () => {
    editRefund();
    fireEvent.click(screen.getByRole('button', { name: 'Income' }));
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    expect(history()).toEqual([expect.objectContaining({ field: 'kind', old_value: 'Refund', new_value: 'Income' })]);
    cleanup();
  });
});
