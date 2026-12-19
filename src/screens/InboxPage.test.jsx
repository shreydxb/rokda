import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderScreen } from '../test/renderScreen';

// The page reads through its real data hook, over a stand-in for the
// database: each table answers with what `responses` holds for it.
const responses = new Map();
const reads = [];
vi.mock('../lib/supabaseClient', () => {
  const builder = (table) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      order: () => chain,
      range: () => Promise.resolve(responses.get(table) ?? { data: [], error: null }),
    };
    return chain;
  };
  return {
    supabase: {
      from: (table) => {
        reads.push(table);
        return builder(table);
      },
      rpc: (name) => {
        reads.push(`rpc:${name}`);
        return builder(`rpc:${name}`);
      },
    },
  };
});
vi.mock('../lib/useHousehold', () => ({
  useHousehold: () => ({ household: { id: 'hh', name: 'Test' }, members: [{ id: 'm1', display_name: 'Alex' }], me: { id: 'm1' }, loading: false, error: null, reload: async () => {} }),
}));

const ITEM = { id: 'i1', household_id: 'hh', status: 'pending', source: 'telegram', member_id: 'm1', raw_text: 'Cafe 45', parsed_amount: 45, parsed_merchant: 'Cafe', parsed_account_id: 'a1', parsed_category_id: 'c1', parsed_date: '2026-11-10', confidence: 0.95, created_at: '2026-11-10T08:00:00Z' };
const ok = (data) => ({ data, error: null });
const failed = { data: null, error: { message: 'network error' } };
function stock() {
  responses.clear();
  reads.length = 0;
  responses.set('intake', ok([ITEM, { ...ITEM, id: 'i2', parsed_merchant: 'Shop', parsed_category_id: null, confidence: 0.5 }, { ...ITEM, id: 'i3', status: 'approved' }]));
  responses.set('accounts', ok([{ id: 'a1', name: 'Bank card', type: 'credit_card', archived_at: null, is_shared: true }]));
  responses.set('categories', ok([{ id: 'c1', name: 'Dining out', kind: 'expense', parent_id: null }]));
}

const { default: InboxPage } = await import('./InboxPage');
const { INBOX_COUNT_EVENT } = await import('../shell/useInboxCount');

// The Inbox as its own page (the revamp, phase 4c; design/prototype Inbox):
// its count in the title, bulk approval in the header beside Refresh.
describe('Inbox page', () => {
  beforeEach(stock);
  const open = () =>
    renderScreen(
      <MemoryRouter initialEntries={['/inbox']}>
        <InboxPage />
      </MemoryRouter>,
    );

  it('says how many wait in its title, and offers to approve the ones read cleanly from the header', async () => {
    open();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Inbox · 2 waiting'));
    const bulk = screen.getByRole('button', { name: 'Approve 1 read cleanly' });
    expect(bulk.closest('.fresh-row')).not.toBeNull();
  });

  it('tells the sidebar how many wait', async () => {
    const seen = [];
    const listen = (e) => seen.push(e.detail);
    window.addEventListener(INBOX_COUNT_EVENT, listen);
    open();
    await waitFor(() => expect(seen.at(-1)).toBe(2));
    window.removeEventListener(INBOX_COUNT_EVENT, listen);
  });

  // The fresh review of 4c: an Inbox not read yet is not an empty one.
  it('says no count, and tells the sidebar none, until the Inbox has been read', async () => {
    responses.set('intake', failed);
    const seen = [];
    const listen = (e) => seen.push(e.detail);
    window.addEventListener(INBOX_COUNT_EVENT, listen);
    open();
    await screen.findByText('Couldn’t load the inbox.');
    window.removeEventListener(INBOX_COUNT_EVENT, listen);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Inbox');
    expect(seen).toEqual([]);
  });

  // SHR-432: the page read all of Overview's tables, waited for every one,
  // and named a failed tax-return read in its own banner.
  it('reads only the six tables the review uses, so a failed tax-return read is not its concern', async () => {
    responses.set('tax_returns', failed);
    open();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Inbox · 2 waiting'));
    expect([...new Set(reads)].sort()).toEqual(['accounts', 'categories', 'category_rules', 'fx_rate_history', 'intake', 'transactions']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names a failed read of one of its own tables', async () => {
    responses.set('transactions', failed);
    open();
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn’t load transactions\./);
  });
});
