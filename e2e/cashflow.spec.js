import { test, expect } from '@playwright/test';
import { stubSupabase } from './fixtures.js';

// Money -> Cash flow (docs/decisions.md, "Cash flow shows where the money
// went"): the month's money in and out drawn as a flow, each group a link to
// its records, and month by month what was kept.
test('Cash flow draws where the money went and opens a group’s records', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/money?tab=cashflow', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Cash flow' })).toHaveAttribute('aria-current', 'page');
  const months = page.getByRole('region', { name: 'Money in and out by month' });
  await expect(months).toBeVisible();
  // The fixtures' records are spread over recent months; pick the last one
  // with any and open its flow.
  const flow = page.locator('.cf-diagram');
  if ((await flow.count()) === 0) {
    const withData = months.locator('tbody tr').filter({ hasNot: page.getByText('No records') }).first();
    await withData.getByRole('button').click();
  }
  await expect(flow).toBeVisible();
  const group = flow.locator('a.cf-label-right').first();
  await expect(group).toBeVisible();
  await group.click();
  await expect(page).toHaveURL(/tab=activity/);
});
