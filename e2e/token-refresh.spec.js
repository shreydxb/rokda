import { test, expect } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { stubSupabase } from './fixtures.js';

// A signed-in member's token is refreshed about hourly, and a refresh in one
// tab reaches every tab of the same browser. Each new token is checked again
// for its second step, and while that check ran the app showed the two-step
// screen in place of every page, closing an open editor and losing what had
// been typed in it.

test('an open editor and what was typed in it survive a new token from another tab', async ({ page, context, baseURL }) => {
  await stubSupabase(page);
  await page.goto('/money?tab=activity', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });
  await page.locator('.om-tx-row .mn-open').first().click();
  const editor = page.getByRole('dialog', { name: 'Edit transaction' });
  const note = editor.locator('textarea');
  await note.fill('half-typed correction');

  // The second tab signs in with a token of its own, as a refresh does, and
  // stores it where every tab of this browser reads its session.
  const other = await context.newPage();
  await stubSupabase(other);
  await other.goto(new URL('/', baseURL).href, { waitUntil: 'domcontentloaded' });
  await expect(other.getByRole('navigation')).toBeVisible({ timeout: 15_000 });
  await page.bringToFront();

  // Long enough for this tab to hear of the new token and check it.
  await page.waitForTimeout(1_000);
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toHaveCount(0);
  await expect(editor).toBeVisible();
  await expect(note).toHaveValue('half-typed correction');
});

// Two tabs whose session runs out together each ask for a new token with the
// same refresh token. One wins and stores its new session; the other is either
// turned away (that refresh token is spent) or answered with a session of its
// own, which supabase-js discards because storage has moved on. Before
// supabase-js 2.117.1 the losing tab took either as "no session", and the read
// that was waiting on the refresh went out signed out.
const STORAGE_KEY = 'sb-e2e-auth-token';
// The stub's token under another signature: the same member, in a token
// neither tab has seen, so a read can be traced to the refresh that issued it.
const resign = (token, signature) => token.replace(/[^.]+$/, Buffer.from(signature).toString('base64url'));

const LOSING_ANSWERS = [
  { name: 'turned away as already used', answer: () => ({ status: 400, json: { code: 400, error_code: 'refresh_token_already_used', msg: 'Invalid Refresh Token: Already Used' } }) },
  { name: 'given a session of its own', answer: (won) => ({ json: { ...won, access_token: resign(won.access_token, 'lost'), refresh_token: 'e2e-refresh-token-lost' } }) },
];

for (const { name, answer } of LOSING_ANSWERS) {
  test(`two tabs refresh one expired session: the tab ${name} still reads signed in`, async ({ context, baseURL }) => {
    const tabs = [];
    const refreshes = [];
    for (let i = 0; i < 2; i += 1) {
      const page = await context.newPage();
      const reads = [];
      await stubSupabase(page, { onRest: (request) => reads.push(request.headers()['authorization']) });
      // Held until the test answers it, so the two tabs' refreshes overlap.
      await page.route('**/auth/v1/token**', (route) => new Promise((answered) => refreshes.push({ page, route, answered })));
      await page.goto(new URL('/money', baseURL).href, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.om-main .ov-skel')).toHaveCount(0, { timeout: 15_000 });
      tabs.push({ page, reads });
    }

    // The session runs out, in the storage both tabs read. Set after loading,
    // because a tab that starts with an expired session refreshes before it
    // reads anything, and so never races.
    const expired = await tabs[0].page.evaluate((key) => {
      const session = { ...JSON.parse(localStorage.getItem(key)), expires_at: Math.floor(Date.now() / 1000) - 60 };
      localStorage.setItem(key, JSON.stringify(session));
      return session;
    }, STORAGE_KEY);

    // Each tab reads its page again, and each needs a new token first.
    for (const { page } of tabs) await page.getByRole('button', { name: 'Refresh' }).click();
    await expect.poll(() => refreshes.length, { message: 'both tabs ask for a new token at once' }).toBe(2);
    // Counted from here: a read still on its way from loading went out before
    // the session ran out, and the reads that matter wait on the refreshes.
    // Signed in, though, like every read: a signed-out one carries the public
    // key in the token's place (SHR-453).
    for (const tab of tabs) {
      expect(tab.reads, 'a read went out signed out before the session ran out').not.toContain('Bearer e2e-key');
      tab.reads.length = 0;
    }

    const [won, lost] = refreshes;
    const session = { ...expired, access_token: resign(expired.access_token, 'won'), refresh_token: 'e2e-refresh-token-won', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 };
    await won.route.fulfill({ json: session });
    won.answered();
    await expect.poll(() => won.page.evaluate((key) => JSON.parse(localStorage.getItem(key)).refresh_token, STORAGE_KEY)).toBe(session.refresh_token);
    await lost.route.fulfill(answer(session));
    lost.answered();

    // Every read since the session ran out, in either tab, carries the
    // winning token; the losing tab's included, and none goes out signed out.
    const losing = tabs.find((tab) => tab.page === lost.page);
    await expect.poll(() => losing.reads.length).toBeGreaterThan(0);
    for (const { page } of tabs) await expect(page.locator('.om-main .ov-skel')).toHaveCount(0);
    for (const { reads } of tabs) expect(reads).toEqual(reads.map(() => `Bearer ${session.access_token}`));
  });
}
