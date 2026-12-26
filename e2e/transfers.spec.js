import { test, expect } from '@playwright/test';
import { stubSupabase, data, txn, dayThisMonth, ids } from './fixtures.js';

// Money moved between the household's own accounts is a transfer: two sides,
// one link, and neither income nor spending (SHR-234).

const OUT = '77777777-7777-4777-8777-0000000000c1';
const IN = '77777777-7777-4777-8777-0000000000c2';
const transactions = [
  ...data.transactions,
  txn(OUT, ids.A_CURRENT, null, -5000, dayThisMonth(1), { kind: 'transfer', merchant: null }),
  txn(IN, ids.A_SAVINGS, null, 5000, dayThisMonth(1), { kind: 'transfer', merchant: null }),
];
const links = [{ id: '99999999-7777-4777-8777-000000000001', household_id: ids.HH, kind: 'transfer', from_transaction_id: OUT, to_transaction_id: IN, created_by: ids.ME, created_at: `${dayThisMonth(1)}T09:00:00+00:00` }];

async function openActivity(page, options = {}) {
  await stubSupabase(page, { tables: { transactions, transaction_links: links }, ...options });
  await page.goto('/money', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });
}

test('a transfer shows where the money went and stays out of the totals', async ({ page }) => {
  await openActivity(page);
  await expect(page.locator('.om-tx-row').filter({ hasText: 'To Savings' })).toHaveCount(1);
  await expect(page.locator('.om-tx-row').filter({ hasText: 'From Current account' })).toHaveCount(1);
  // The fixtures' own income and spending, unchanged by the 5,000 moved.
  await expect(page.locator('.mn-summary')).toContainText('Income 18,000');
  await page.getByRole('button', { name: 'About these totals' }).click();
  await expect(page.getByRole('note')).toContainText('2 transfers between your own accounts count as neither.');

  await page.locator('.om-tx-row').filter({ hasText: 'To Savings' }).locator('.mn-open').click();
  await expect(page.getByRole('dialog', { name: 'Edit transfer' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveValue('5000');
});

test('a new transfer is recorded as both sides in one call', async ({ page }) => {
  // Every call that isn't a table read, by its exact path: a misspelled
  // function, or one nobody expected, fails here. The stub alone would answer
  // it as if it had worked.
  const calls = [];
  await openActivity(page, {
    rpc: {
      dividend_feed_status: [],
      record_transfer: { link_id: links[0].id, from_transaction_id: OUT, to_transaction_id: IN },
    },
    onRest: (request) => {
      const path = new URL(request.url()).pathname.split('/rest/v1/')[1];
      if (['rpc/dividend_feed_status', 'rpc/holding_history'].includes(path)) return; // reads, on every open
      if (request.method() !== 'GET' || path.startsWith('rpc/')) calls.push([path, request.postDataJSON()]);
    },
  });
  await page.getByRole('button', { name: '+ Transaction' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Transfer', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add transfer' });
  await dialog.getByLabel('Amount').fill('750');
  await dialog.getByLabel('From account').selectOption({ label: 'Current account' });
  await dialog.getByLabel('To account').selectOption({ label: 'Savings' });
  await dialog.getByLabel('Date').fill('2026-12-15');
  const reread = page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/rest/v1/transactions'));
  await dialog.getByRole('button', { name: 'Add transfer' }).click();
  await expect(dialog).toHaveCount(0);
  // The dialog closes before the page reads itself again, so a stray call
  // after the save is only seen once that is over.
  await reread;
  await page.waitForTimeout(500);
  expect(calls).toEqual([['rpc/record_transfer', {
    p_household_id: ids.HH,
    p_from_account_id: ids.A_CURRENT,
    p_to_account_id: ids.A_SAVINGS,
    p_amount: 750,
    p_occurred_at: '2026-12-15',
    p_note: '',
    p_is_shared: true,
    p_owner_member_id: null,
    p_transfer_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
  }]]);
});
