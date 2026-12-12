import { test, expect } from '@playwright/test';
import { data, ids, stubSupabase, txn } from './fixtures.js';

// Recurring's subscription finder (docs/decisions.md, "Recurring finds what
// looks like a subscription"): a merchant charged monthly for about the same
// amount, not a bill yet, offered as one.
test('Recurring offers a merchant charged every month as a bill', async ({ page }) => {
  const now = new Date();
  const day = (monthsBack) => {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsBack, 3);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-03`;
  };
  const charges = [3, 2, 1].map((m, i) => txn(`77777777-0000-4000-8000-0000000000b${i}`, ids.A_CARD, ids.C_DINING, -29, day(m), { merchant: 'Cloud storage' }));
  await stubSupabase(page, { tables: { transactions: [...data.transactions, ...charges] } });
  await page.goto('/money?tab=recurring', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });
  const found = page.getByRole('region', { name: 'Subscriptions found' });
  await expect(found).toContainText('Cloud storage');
  await expect(found).toContainText('Monthly');
  await found.getByRole('button', { name: 'Add Cloud storage as a bill' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
