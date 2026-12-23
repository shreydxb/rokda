import { describe, it, expect } from 'vitest';
import { balancesToConfirm, budgetSummary, monthStatements, monthlyReview, possibleTransfers, reviewMonth, reviewReturn, withReviewReturn } from './monthlyReview';

// 16 October 2026: September is the month just ended.
const NOW = new Date(2026, 9, 16, 12);
const SEPT = { year: 2026, month: 9 };

const CURRENT = 'current';
const CARD = 'card';
const account = (id, extra = {}) => ({ id, name: id, type: 'checking', created_at: '2026-01-01T00:00:00Z', archived_at: null, balance_as_of: '2026-10-02T09:00:00Z', ...extra });
const card = account(CARD, { name: 'Bank card', type: 'credit_card', statement_day: 20 });
const tx = (id, extra = {}) => ({ id, account_id: CURRENT, amount: -100, kind: 'expense', category_id: 'groceries', is_split: false, needs_review: false, occurred_at: '2026-09-10', ...extra });

const byId = (review) => Object.fromEntries(review.checks.map((c) => [c.id, c]));

describe('reviewMonth', () => {
  it('opens on the month just ended', () => {
    expect(reviewMonth(null, NOW)).toEqual(SEPT);
  });

  it('opens an earlier month from the address, but never the running one', () => {
    expect(reviewMonth('2026-07', NOW)).toEqual({ year: 2026, month: 7 });
    expect(reviewMonth('2026-10', NOW)).toEqual(SEPT);
    expect(reviewMonth('2026-13', NOW)).toEqual(SEPT);
    expect(reviewMonth('soon', NOW)).toEqual(SEPT);
  });
});

describe('withReviewReturn and reviewReturn', () => {
  it('carries the month out of the review and offers the way back', () => {
    const href = withReviewReturn('/money?tab=activity&review=1&from=2026-09-01', { year: 2026, month: 9 });
    expect(href).toBe('/money?tab=activity&review=1&from=2026-09-01&reviewing=2026-09');
    expect(withReviewReturn('/wealth', { year: 2026, month: 9 })).toBe('/wealth?reviewing=2026-09');
    expect(reviewReturn(new URL(href, 'https://x').searchParams, NOW)).toEqual({ year: 2026, month: 9, href: '/money?tab=monthend&month=2026-09', label: 'September' });
  });

  it('offers nothing for a month the review cannot show', () => {
    expect(reviewReturn(new URLSearchParams(''), NOW)).toBeNull();
    expect(reviewReturn(new URLSearchParams('reviewing=2026-10'), NOW)).toBeNull();
    expect(reviewReturn(new URLSearchParams('reviewing=nonsense'), NOW)).toBeNull();
  });
});

describe('monthlyReview', () => {
  const settled = {
    transactions: [tx('a')],
    accounts: [account(CURRENT), card],
    statementReconciliations: [{ account_id: CARD, statement_date: '2026-09-20', status: 'confirmed' }],
    netWorthSnapshots: [],
  };

  // The statements moved to Month end's step 2 (the revamp, phase 4d).
  it('links the card statements to the month’s step 2 on Month end', () => {
    expect(byId(monthlyReview(SEPT, settled, NOW)).statements.href).toBe('/money?tab=monthend&month=2026-09&step=2');
  });

  it('counts only what holds the month up, and is complete once it is closed', () => {
    const open = monthlyReview(SEPT, settled, NOW);
    expect(open.label).toBe('September 2026');
    expect(byId(open).close.status).toBe('todo');
    expect(open).toMatchObject({ done: 5, total: 6, complete: false });

    const closed = monthlyReview(SEPT, { ...settled, netWorthSnapshots: [{ snapshot_date: '2026-09-01' }] }, NOW);
    // Balances feed the close, so a closed month no longer asks for them.
    expect(byId(closed).balances).toBeUndefined();
    expect(closed).toMatchObject({ done: 5, total: 5, complete: true, closed: true });
  });

  it('lists flagged and uncategorised records in the month only, linking to them', () => {
    const transactions = [
      tx('flagged', { needs_review: true }),
      tx('bare', { category_id: null }),
      tx('split', { category_id: null, is_split: true }),
      tx('moved', { category_id: null, kind: 'transfer' }),
      tx('august', { category_id: null, needs_review: true, occurred_at: '2026-08-31' }),
      tx('october', { category_id: null, needs_review: true, occurred_at: '2026-10-01' }),
    ];
    const checks = byId(monthlyReview(SEPT, { ...settled, transactions }, NOW));
    expect(checks.review).toMatchObject({ status: 'todo', count: 1, href: '/money?tab=activity&who=both&review=1&from=2026-09-01&to=2026-09-30' });
    expect(checks.categorise).toMatchObject({ status: 'todo', count: 1, href: '/money?tab=activity&who=both&cat=none&from=2026-09-01&to=2026-09-30' });
  });

  // The review of the whole revamp: a refund linked to an earlier month's
  // purchase is filed under the purchase's category, so it has none of its
  // own to give, and the database refuses one. It held the step open.
  it('does not ask for a category on a refund filed with its purchase', () => {
    const transactions = [tx('refund', { category_id: null, kind: 'refund', amount: 50 })];
    const transactionLinks = [{ kind: 'refund', from_transaction_id: 'purchase-in-august', to_transaction_id: 'refund' }];
    expect(byId(monthlyReview(SEPT, { ...settled, transactions, transactionLinks }, NOW)).categorise).toMatchObject({ status: 'done', count: 0 });
  });

  it('suggests transfers without letting them hold the month up', () => {
    const transactions = [tx('out', { amount: -500, category_id: null }), tx('in', { account_id: CARD, amount: 500, kind: 'income', category_id: null, occurred_at: '2026-09-11' })];
    const review = monthlyReview(SEPT, { ...settled, transactions }, NOW);
    const check = byId(review).transfers;
    expect(check.status).toBe('note');
    expect(check.pairs.map((p) => [p.out.id, p.in.id])).toEqual([['out', 'in']]);
    expect(review.total).toBe(6);
  });

  it('notes refunds not yet linked to their purchase, without holding the month up', () => {
    const transactions = [tx('p'), tx('linked', { amount: 20, kind: 'refund', occurred_at: '2026-09-12' }), tx('loose', { amount: 10, kind: 'refund', occurred_at: '2026-09-13' })];
    const transactionLinks = [{ id: 'l', kind: 'refund', from_transaction_id: 'p', to_transaction_id: 'linked' }];
    const review = monthlyReview(SEPT, { ...settled, transactions, transactionLinks }, NOW);
    expect(byId(review).refunds).toMatchObject({ status: 'note', count: 1, required: false, href: '/money?tab=activity&who=both&kind=refund&from=2026-09-01&to=2026-09-30' });
    expect(review.total).toBe(6);
  });

  it('asks about records that look recorded twice until one goes or both are confirmed', () => {
    const transactions = [tx('a', { merchant: 'Cafe', created_at: '2026-09-10T08:00:00Z' }), tx('b', { merchant: 'Cafe', occurred_at: '2026-09-11', created_at: '2026-09-11T08:00:00Z' })];
    const check = byId(monthlyReview(SEPT, { ...settled, transactions }, NOW)).duplicates;
    expect(check).toMatchObject({ status: 'todo', count: 1, required: true });
    expect(check.pairs.map((p) => [p.first.id, p.second.id])).toEqual([['a', 'b']]);
    const transactionLinks = [{ kind: 'duplicate_confirmed', from_transaction_id: 'a', to_transaction_id: 'b' }];
    expect(byId(monthlyReview(SEPT, { ...settled, transactions, transactionLinks }, NOW)).duplicates.status).toBe('done');
  });

  it('asks for the AED debited on payments in other currencies, only in a month that had them', () => {
    expect(byId(monthlyReview(SEPT, settled, NOW)).estimates).toBeUndefined();
    const transactions = [
      tx('home', { amount: -1000, currency: 'INR', native_amount: -23000, aed_estimated: true }),
      tx('shop', { amount: -146.9, currency: 'USD', native_amount: -40, aed_estimated: false }),
    ];
    const review = monthlyReview(SEPT, { ...settled, transactions }, NOW);
    expect(byId(review).estimates).toMatchObject({ status: 'todo', count: 1, required: true, href: '/money?tab=activity&who=both&est=1&from=2026-09-01&to=2026-09-30' });
    expect(review.total).toBe(7);
  });

  it("notes an earlier month that was never closed, since it can't be closed now", () => {
    const review = monthlyReview({ year: 2026, month: 7 }, { ...settled, transactions: [] }, NOW);
    expect(byId(review).close).toMatchObject({ status: 'note', required: false, href: null });
  });
});

describe('possibleTransfers', () => {
  it('pairs each record once, and never a split purchase', () => {
    const out = tx('out', { amount: -500 });
    const in1 = tx('in1', { account_id: CARD, amount: 500, kind: 'income' });
    const in2 = tx('in2', { account_id: CARD, amount: 500, kind: 'income', occurred_at: '2026-09-12' });
    const split = tx('split', { amount: -500, is_split: true, category_id: null, occurred_at: '2026-09-12' });
    const rows = [out, in1, in2, split];
    expect(possibleTransfers(rows, rows).map((p) => `${p.out.id}>${p.in.id}`)).toEqual(['out>in1']);
  });
});

describe('monthStatements', () => {
  it('takes the statement each open card closed in the month', () => {
    const later = account('later', { type: 'credit_card', statement_day: 5, created_at: '2026-09-10T00:00:00Z' });
    const closedCard = account('closed', { type: 'credit_card', statement_day: 5, archived_at: '2026-09-01' });
    const noDay = account('noday', { type: 'credit_card' });
    const rows = monthStatements(SEPT, [card, later, closedCard, noDay], [{ account_id: CARD, statement_date: '2026-09-20', status: 'mismatch' }]);
    expect(rows.map((r) => [r.account.id, r.statementDate, r.status, r.settled])).toEqual([[CARD, '2026-09-20', 'mismatch', false]]);
  });

  it('clamps a statement day to a short month', () => {
    const late = account('late', { type: 'credit_card', statement_day: 31 });
    expect(monthStatements({ year: 2026, month: 2 }, [late])[0].statementDate).toBe('2026-02-28');
  });

  // 00:30 on the 6th in Dubai, still the 5th in UTC and further west (SHR-467).
  it('leaves out a card added in Dubai the day after its statement closed', () => {
    const added = account('added', { type: 'credit_card', statement_day: 5, created_at: '2026-09-05T20:30:00Z' });
    expect(monthStatements(SEPT, [added])).toEqual([]);
  });
});

describe('balancesToConfirm', () => {
  it('asks for balances not confirmed since the month ended', () => {
    const accounts = [
      account('fresh'),
      account('old', { balance_as_of: '2026-09-15T00:00:00Z' }),
      account('never', { balance_as_of: null }),
      account('fd', { type: 'fd', principal: 1000, interest_rate_pct: 5, balance_as_of: null }),
      account('gone', { balance_as_of: null, archived_at: '2026-09-20' }),
      account('new', { balance_as_of: null, created_at: '2026-10-05T00:00:00Z' }),
    ];
    expect(balancesToConfirm(SEPT, accounts).map((a) => a.id)).toEqual(['old', 'never']);
  });

  // Each is 00:30 in Dubai, still the day before in UTC and further west (SHR-467).
  it('reads the day an account was added, and its balance confirmed, in Dubai', () => {
    const accounts = [
      account('added 1 Oct', { balance_as_of: null, created_at: '2026-09-30T20:30:00Z' }),
      account('confirmed 30 Sep', { balance_as_of: '2026-09-29T20:30:00Z' }),
      account('confirmed 29 Sep', { balance_as_of: '2026-09-28T20:30:00Z' }),
    ];
    expect(balancesToConfirm(SEPT, accounts).map((a) => a.id)).toEqual(['confirmed 29 Sep']);
  });
});

describe('budgetSummary', () => {
  it('compares the month with its budget by group, leaving savings targets out', () => {
    const categories = [
      { id: 'food', name: 'Food', parent_id: null },
      { id: 'groceries', name: 'Groceries', parent_id: 'food' },
      { id: 'fun', name: 'Fun', parent_id: null },
      { id: 'saving', name: 'Saving', parent_id: null, is_savings: true },
    ];
    const budgets = [
      { category_id: 'groceries', year: 2026, month: 9, amount: 300 },
      { category_id: 'fun', year: 2026, month: 9, amount: 200 },
      { category_id: 'saving', year: 2026, month: 9, amount: 1000 },
      { category_id: 'fun', year: 2026, month: 8, amount: 999 },
    ];
    const transactions = [
      tx('g', { amount: -400, category_id: 'groceries' }),
      tx('f', { amount: -150, category_id: 'fun' }),
      tx('x', { amount: -50, category_id: null }),
    ];
    const summary = budgetSummary(SEPT, { transactions, budgets, categories }, NOW);
    expect(summary).toMatchObject({ budgeted: 500, spentInBudget: 550, outside: 50, total: 600, hasBudget: true });
    expect(summary.over).toEqual([{ categoryId: 'food', name: 'Food', budget: 300, spent: 400 }]);
  });
});
