import { test, expect } from '@playwright/test';
import { stubSupabase, data, txn, dayThisMonth, ids } from './fixtures.js';

// Asked for by the owner in December: a change made anywhere (the bot, the
// other member, another tab) shows on every open page by itself, and moving
// between pages does not start each one from nothing.

const ready = (page) => expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });

test('a record from the bot shows by itself on an open page, and on the next page opened', async ({ page }) => {
  const transactions = [...data.transactions];
  const intake = [...(data.intake ?? [])];
  const { announce } = await stubSupabase(page, { tables: { transactions, intake } });
  await page.goto('/money', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();

  transactions.push(txn('77777777-0000-4000-8000-0000000000ba', ids.A_CARD, ids.C_GROCERIES, -55, dayThisMonth(31), { merchant: 'Said to the bot' }));
  announce('transactions');
  await expect(page.getByText('Said to the bot')).toBeVisible({ timeout: 3_000 });
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.locator('.hm-grid').getByText('Said to the bot')).toBeVisible();
});

test('the Inbox count in the sidebar follows what the bot adds', async ({ page }) => {
  const intake = [...(data.intake ?? [])];
  const { announce } = await stubSupabase(page, { tables: { intake } });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  const waiting = intake.filter((item) => item.status === 'pending').length;
  const badge = page.locator('.om-nav-count');
  await expect(badge).toHaveText(`${waiting} waiting`);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  intake.push({ ...intake.find((item) => item.status === 'pending'), id: '88888888-0000-4000-8000-0000000000ba' });
  announce('intake');
  await expect(badge).toHaveText(`${waiting + 1} waiting`, { timeout: 3_000 });
});

test('moving to another page shows it at once, from what is already read', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  // What the other pages need comes in behind Home.
  await page.waitForResponse((response) => response.url().includes('/rest/v1/tax_statement_lines'));
  await page.waitForTimeout(500);
  const reads = [];
  page.on('request', (request) => { if (request.url().includes('/rest/v1/')) reads.push(request.url()); });
  for (const [link, heading] of [['Money', 'Money'], ['Wealth', 'Wealth'], ['Planning', 'Planning']]) {
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    // No grey block in between: the page is there on the first look.
    await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 100 });
  }
  expect(reads.filter((url) => /transactions|accounts|holdings/.test(url)), 'a page read its records again on opening').toEqual([]);
});

test('without the channel the page still works, and says nothing of being live', async ({ page }) => {
  await stubSupabase(page, { live: false });
  await page.goto('/money', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await expect(page.locator('.fresh')).toContainText(/Loaded \d{2}:\d{2}/);
  await expect(page.getByText('Live', { exact: true })).toHaveCount(0);
});
