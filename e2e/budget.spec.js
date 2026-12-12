import { test, expect } from '@playwright/test';
import { data, ids, stubSupabase, txn } from './fixtures.js';

// Budget's outlook, track record and what is not budgeted (docs/decisions.md,
// "Budget says what is safe to spend").
test('Budget gives the month’s outlook, how the last month went and what has no budget', async ({ page }) => {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const day = (months, d) => {
    const x = new Date(now.getFullYear(), now.getMonth() - months, d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const budgets = [...data.budgets, { ...data.budgets[0], id: '99999999-0000-4000-8000-0000000000a1', year: last.getFullYear(), month: last.getMonth() + 1 }];
  const rent = data.categories.find((c) => c.name === 'Rent').id;
  const transactions = [...data.transactions, txn('77777777-0000-4000-8000-0000000000a1', ids.A_CURRENT, rent, -6500, day(1, 2), { merchant: 'Landlord' })];
  await stubSupabase(page, { tables: { budgets, transactions } });
  await page.goto('/money?tab=budget', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });
  const hero = page.getByRole('region', { name: 'Spent of budget' });
  await expect(hero).toContainText('Safe a day');
  await expect(hero).toContainText('Month-end forecast');
  await expect(page.getByRole('region', { name: 'Track record' })).toContainText(/Within budget in 1 of 1 month/);
  const unbudgeted = page.getByRole('region', { name: 'Not budgeted yet' });
  await expect(unbudgeted).toContainText('Rent');
  await unbudgeted.getByRole('button', { name: 'Budget Rent' }).click();
  await expect(page.getByRole('dialog', { name: 'Set budget' })).toBeVisible();
});
