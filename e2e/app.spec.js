import { test, expect } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { readdirSync } from 'node:fs';
import { data, ids, pickInShell, stubSupabase } from './fixtures.js';

const ROUTES = [
  { path: '/', name: 'overview' },
  { path: '/money', name: 'money' },
  { path: '/wealth', name: 'wealth' },
  { path: '/planning', name: 'planning' },
  { path: '/settings', name: 'settings' },
];

// Errors the app cannot be blamed for: the stub answers everything, but a
// production build still pings for source maps and favicons.
const IGNORABLE = /favicon|sourcemap|\.map\b/i;

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORABLE.test(m.text())) errors.push(`console: ${m.text()}`); });
  return errors;
}

async function gotoReady(page, path) {
  // Deliberately NOT waitUntil:'networkidle'. supabase-js keeps an auth
  // refresh timer alive for the life of the page, so the network never goes
  // idle for 500ms and every navigation times out. Wait for the thing that
  // actually matters instead: the shell, then the route's own content.
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main')).toBeVisible();

  // Assert readiness rather than best-effort waiting for it. The first version
  // swallowed the timeout and let the test assert on whatever was on screen,
  // so a route that was merely slow reported as "rendered a blank screen" --
  // a fake finding, and the worst kind, because it accuses the app of a bug
  // the harness invented. expect.poll retries and then fails saying what it
  // actually saw.
  await expect
    .poll(async () => (await page.locator('.om-main').innerText()).trim().length, {
      timeout: 15_000,
      message: `${path} never rendered content`,
    })
    .toBeGreaterThan(20);
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0);
}

// Anything wider than the viewport means a sideways scrollbar on a phone,
// which is the single most common real-world layout fault and completely
// invisible to jsdom.
async function horizontalOverflow(page) {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > limit + 1) {
        const style = getComputedStyle(el);
        // An element allowed to scroll itself is not an overflow fault.
        const scrollable = ['auto', 'scroll'].includes(style.overflowX);
        const insideScroller = el.closest('[style*="overflow"], .om-scroll, table');
        if (!scrollable && !insideScroller) {
          offenders.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} right=${Math.round(r.right)} limit=${limit}`);
        }
      }
    }
    return { documentOverflow: document.documentElement.scrollWidth > limit + 1, offenders: offenders.slice(0, 8) };
  });
}

for (const route of ROUTES) {
  test(`${route.name}: renders, no errors, no horizontal overflow`, async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await stubSupabase(page);
    await gotoReady(page, route.path);

    // It actually rendered something, not an empty shell.
    const text = (await page.locator('.om-main').innerText()).trim();
    expect(text.length, 'main region rendered no text').toBeGreaterThan(20);

    const { documentOverflow, offenders } = await horizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`${route.name}-${testInfo.project.name}.png`), fullPage: true });

    expect(text, `${route.path} leaked a raw value into the UI`).not.toMatch(/NaN|undefined|\[object Object\]/);
    expect(errors, `console/page errors on ${route.path}`).toEqual([]);
    expect(documentOverflow, `page scrolls sideways; offenders: ${offenders.join(' | ')}`).toBe(false);
  });
}

// One test per route rather than one loop over all five: a loop shares a
// single timeout budget across five navigations and fails as a timeout that
// says nothing about which screen is broken.
for (const route of ROUTES) {
  test(`${route.name}: empty household still says something`, async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await stubSupabase(page, { empty: true });
    await gotoReady(page, route.path);

    const text = (await page.locator('.om-main').innerText()).trim();
    await page.screenshot({ path: testInfo.outputPath(`${route.name}-empty-${testInfo.project.name}.png`), fullPage: true });

    // A brand-new household is a real state. A blank panel here is the bug
    // that only ever ships because nobody looked at it with no data.
    expect(text.length, `${route.path} rendered a blank screen with no data`).toBeGreaterThan(20);
    expect(text, `${route.path} leaked a raw value with no data`).not.toMatch(/NaN|undefined|\[object Object\]/);
    expect(errors, `console/page errors on ${route.path} with an empty household`).toEqual([]);
  });
}

// Views behind a tab, which the per-route loop above never opens: Forecast's
// headline row overflowed a phone for as long as it existed, unseen, because
// Planning lands on Plan. The fixture gets income and spend for four closed
// months so the Life plan projects rather than showing its empty state.
// A note checked once a year, for the views below.
const YEARLY_NOTE = {
  id: 'a3a3a3a3-0000-4000-8000-000000000002',
  household_id: 'hh',
  title: 'Protection',
  body: '- Term cover\n- Health cover that outlasts a job\n- Wills and nominations',
  position: 2,
  updated_by: null,
  updated_at: '2026-09-28T10:00:00Z',
  check_yearly: true,
  checked_on: null,
};

const SUBVIEWS = [
  // Goals & debts (the revamp, phase 6b): the goal tables and the debts,
  // and a goal and a debt opened through their addresses.
  { name: 'goals', path: '/planning', tabs: ['Goals & debts'], expectText: 'Kept, not spent · in cash' },
  { name: 'debts', path: '/planning?tab=goals', tabs: [], expectText: 'Extra a month' },
  { name: 'goal-drawer', path: '/planning?tab=goals&goal=dddddddd-0000-4000-8000-000000000002', tabs: [], expectText: 'Linked accounts' },
  { name: 'debt-drawer', path: '/planning?tab=goals&debt=a1a1a1a1-0000-4000-8000-000000000001', tabs: [], expectText: 'Not in net worth until an account is linked.' },
  { name: 'budget-year', path: '/money', tabs: ['Budget', 'Year'], expectText: 'Saved so far' },
  // Plan, which was the Life plan (the revamp, phase 6).
  { name: 'plan', path: '/planning', tabs: [], expectText: 'The pot, year by year' },
  // The fixture's own data: two closed months and a budget, so the plan
  // projects from the budget and must say so.
  { name: 'plan-from-budget', path: '/planning', tabs: [], expectText: 'your budget, for now', history: false },
  // Old links to tabs that have gone land where their content went.
  { name: 'old-life-plan-link', path: '/planning?tab=life', tabs: [], expectText: 'The pot, year by year' },
  { name: 'old-forecast-link', path: '/planning?tab=forecast', tabs: [], expectText: 'The pot, year by year' },
  { name: 'old-drawdown-link', path: '/planning?tab=drawdown', tabs: [], expectText: 'If markets fall' },
  { name: 'old-debt-link', path: '/planning?tab=debt', tabs: [], expectText: 'Extra a month' },
  { name: 'plan-setup', path: '/planning', tabs: [], expectText: 'Set up the plan', tables: { member_life: [] } },
  // A statement that does not match, opened for resolving on Month end (the
  // revamp, phase 4d): the reason box and its buttons.
  { name: 'statements', path: '/money?tab=monthend', tabs: ['Resolve…'], expectText: 'Mark resolved', history: false, tables: { statement_reconciliations: cardStatements } },
  // The largest concentration under Allocation, and its cap set in place
  // (Planning audit, 4.17; the revamp, phase 5b).
  { name: 'investments-concentration', path: '/wealth', tabs: ['Investments'], expectText: 'Technology · sector', history: false, tables: { holdings: concentratedHoldings } },
  { name: 'investments-cap', path: '/wealth', tabs: ['Investments', 'Set a cap'], expectText: 'No single sector or holding above', history: false, tables: { holdings: concentratedHoldings } },
  // Settings like the prototype (the revamp, phase 7): Telegram's two cards,
  // and a member's link drawer opened through its address.
  { name: 'telegram', path: '/settings', tabs: ['Telegram'], expectText: 'Questions that need an answer' },
  { name: 'telegram-link', path: '/settings?tab=telegram&link=22222222-2222-4222-8222-333333333333', tabs: ['Make a new code'], expectText: 'Works once, for 15 minutes.', rpc: { generate_telegram_link_code: '0123456789abcdef0123456789abcdef' } },
  // Every balance on one sheet, from Home.
  { name: 'home-balances', path: '/', tabs: ['Update balances'], expectText: 'What do you have today?' },
  { name: 'bank-sms', path: '/settings', tabs: ['Bank SMS'], expectText: '12 to the Inbox, 3 left out' },
  { name: 'bank-sms-android', path: '/settings?tab=sms', tabs: ['+ Phone', 'Add this phone'], expectText: 'Download the settings file', rpc: { add_capture_phone: { id: 'c1c1c1c1-0000-4000-8000-000000000009', key: 'ab'.repeat(32) } } },
  { name: 'categories', path: '/settings', tabs: ['Categories & rules'], expectText: 'When the merchant' },
  { name: 'backups', path: '/settings', tabs: ['Backups'], expectText: 'Record a backup' },
  { name: 'starter-categories', path: '/settings', tabs: ['Categories & rules', 'Starter set'], expectText: 'Starter categories' },
  {
    name: 'notes',
    path: '/planning',
    tabs: ['Notes'],
    expectText: 'Shared costs by income',
    tables: {
      household_notes: [
        {
          id: 'a3a3a3a3-0000-4000-8000-000000000001',
          household_id: 'hh',
          title: 'Who pays what',
          body: '# Split\nShared costs by income.\n\n- **Rent**, utilities and groceries are shared\n- Each person keeps their own car, phone and family remittances, and a very long line that has to wrap on a phone without pushing the page sideways',
          position: 1,
          updated_by: null,
          updated_at: '2026-09-28T10:00:00Z',
        },
      ],
    },
  },
  // A note checked once a year, never checked yet: on the note and on
  // Overview's Needs attention (Planning audit, 4.18).
  { name: 'notes-yearly-check', path: '/planning', tabs: ['Notes'], expectText: 'Checked once a year · not checked yet', tables: { household_notes: [YEARLY_NOTE] } },
  { name: 'overview-yearly-check', path: '/', tabs: [/^Show all \d+$/], expectText: 'Yearly check due', tables: { household_notes: [YEARLY_NOTE] } },
  // A policy paid in rupees: Plan puts it through a weakening rupee
  // (Planning audit, 4.19).
  { name: 'plan-rupee', path: '/planning', tabs: [], expectText: 'If the rupee weakens', tables: { independence_income: rupeeIncome } },
];

// The fixture's other income and a policy maturing in rupees.
function rupeeIncome() {
  return [
    ...data.independence_income,
    { id: 'a2a2a2a2-0000-4000-8000-000000000009', household_id: data.households[0].id, name: 'Policy maturity', kind: 'lump_sum', in_year: new Date().getFullYear() + 15, amount: 2500000, currency: 'INR', starts_after_years: 0, lasts_years: null, note: '' },
  ];
}

// Two chip makers and a world fund: 57% of the investments in one sector.
function concentratedHoldings() {
  const [fund] = data.holdings;
  return [
    { ...fund, id: 'abababab-0000-4000-8000-000000000001', name: 'Chip maker A', asset_class: 'us_equity', sector: 'technology', value_aed: 30000, price_provider: null },
    { ...fund, id: 'abababab-0000-4000-8000-000000000002', name: 'Chip maker B', asset_class: 'us_equity', sector: 'technology', value_aed: 27000, price_provider: null },
    { ...fund, id: 'abababab-0000-4000-8000-000000000003', name: 'World fund', asset_class: 'intl_equity', sector: 'broad', value_aed: 43000, price_provider: null },
  ];
}

// The Platinum card's two latest statements (it closes on the 10th): the
// latest checked and not matching, by a cent, the one before marked done.
function cardStatements() {
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const back = new Date(now.getFullYear(), now.getMonth(), 10) >= today ? 1 : 0;
  const close = (n) => new Date(now.getFullYear(), now.getMonth() - back - n, 10);
  const start = (n) => new Date(now.getFullYear(), now.getMonth() - back - n - 1, 11);
  const card = data.accounts.find((a) => a.type === 'credit_card').id;
  const row = (n, over) => ({
    household_id: 'hh', account_id: card, statement_date: iso(close(n)), period_start: iso(start(n)), due_date: null,
    statement_balance: null, statement_spend: null, note: null, closed_by_member_id: null, closed_at: null,
    asked_prompts: [], last_asked_on: null, created_at: `${iso(close(n))}T09:00:00Z`, updated_at: `${iso(close(n))}T09:00:00Z`, ...over,
  });
  return [
    row(0, { id: 'a4a4a4a4-0000-4000-8000-000000000001', status: 'mismatch', statement_spend: 100.02, statement_balance: 3200.75, closed_at: `${iso(today)}T08:00:00Z`, note: 'Checked against the PDF' }),
    row(1, { id: 'a4a4a4a4-0000-4000-8000-000000000002', status: 'confirmed', closed_at: `${iso(close(1))}T12:00:00Z` }),
  ];
}

function closedMonthsOfHistory() {
  const now = new Date();
  const day = (back, d) => {
    const x = new Date(now.getFullYear(), now.getMonth() - back, d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const [salary, , groceries] = data.transactions;
  const rows = [];
  for (let back = 1; back <= 4; back++) {
    rows.push({ ...salary, id: `77777777-9999-4000-8000-00000000010${back}`, occurred_at: day(back, 1), created_at: `${day(back, 1)}T09:00:00+00:00` });
    rows.push({ ...groceries, id: `77777777-9999-4000-8000-00000000020${back}`, occurred_at: day(back, 9), created_at: `${day(back, 9)}T09:00:00+00:00` });
  }
  return [...data.transactions, ...rows];
}

for (const view of SUBVIEWS) {
  test(`${view.name}: renders, no errors, no horizontal overflow`, async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    const tables = Object.fromEntries(Object.entries(view.tables ?? {}).map(([k, v]) => [k, typeof v === 'function' ? v() : v]));
    await stubSupabase(page, { tables: { ...(view.history === false ? {} : { transactions: closedMonthsOfHistory() }), ...tables }, rpc: view.rpc });
    await gotoReady(page, view.path);
    for (const tab of view.tabs) await page.getByRole('button', { name: tab, exact: typeof tab === 'string' }).first().click();
    await expect(page.locator('.om-main')).toContainText(view.expectText);

    const text = (await page.locator('.om-main').innerText()).trim();
    const { documentOverflow, offenders } = await horizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`${view.name}-${testInfo.project.name}.png`), fullPage: true });

    expect(text, `${view.name} leaked a raw value into the UI`).not.toMatch(/NaN|undefined|\[object Object\]|Infinity/);
    expect(errors, `console/page errors on ${view.name}`).toEqual([]);
    expect(documentOverflow, `page scrolls sideways; offenders: ${offenders.join(' | ')}`).toBe(false);
  });
}

test('keyboard: tab reaches the nav and focus is visible', async ({ page }) => {
  await stubSupabase(page);
  await gotoReady(page, '/');

  const seen = [];
  let reachedNav = false;
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(),
        inNav: !!el.closest('.om-nav-list'),
        // Something must mark focus: an outline, a ring, or a border change.
        marked: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none',
        visible: r.width > 0 && r.height > 0,
      };
    });
    if (!info) continue;
    seen.push(info);
    if (info.inNav) reachedNav = true;
  }

  expect(seen.length, 'nothing was focusable by keyboard').toBeGreaterThan(3);
  expect(reachedNav, 'tabbing never reached the main navigation').toBe(true);
  const unmarked = seen.filter((s) => s.visible && !s.marked).length;
  expect(unmarked, `${unmarked} of ${seen.length} focused elements showed no visible focus indicator`).toBe(0);
});

// On a phone the household, currency and account controls once took a third
// of the first screen, and Overview's decisions sat under the chart, about
// 1,000px down. Now they fold behind one button and the decisions come first.
test('phone: the header folds and the decisions start on the first screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'phone layout only');
  await stubSupabase(page);
  await gotoReady(page, '/');

  const header = await page.locator('.om-side').boundingBox();
  expect(header.height, 'the phone header is taller than a bar and the nav').toBeLessThan(140);
  const scope = page.getByRole('group', { name: 'Household scope' });
  await expect(scope).toBeHidden();

  // What needs a decision comes first on Home (the redesign, December 2026).
  const attention = await page.locator('.hm-needs').boundingBox();
  expect(attention.y, 'To do starts later than the second screen').toBeLessThan(page.viewportSize().height * 2);

  const toggle = page.locator('.om-sidetoggle');
  await expect(toggle).toHaveText(/Both · AED/);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(scope).toBeVisible();
  await scope.getByRole('button', { name: 'Me' }).click();
  await expect(toggle).toHaveText(/Me · AED/);
});

// A finger needs about 44px (Planning audit, 0b-F). Every control on these
// screens is that tall on a phone, or is a text link with an invisible 44px
// margin around it (its ::after).
test('phone: every control is big enough for a finger', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'phone layout only');
  await stubSupabase(page);
  for (const path of ['/planning', '/planning?tab=life', '/planning?tab=debt', '/inbox']) {
    await gotoReady(page, path);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('.om-main button, .om-main a')]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          if (!box.width || !box.height) return false;
          const reach = getComputedStyle(el, '::after');
          const height = reach.content === 'none' ? box.height : Math.max(box.height, parseFloat(reach.height) || 0);
          return height < 43.5;
        })
        .map((el) => `${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)} (${Math.round(el.getBoundingClientRect().height)}px)`),
    );
    expect(small, `controls under 44px on ${path}`).toEqual([]);
  }
});

// Plan's sliders (docs/decisions.md, "Plan answers as you drag"): the year
// follows the pointer, and the slider stays under it while the page answers.
test('dragging a slider on Plan moves the year, and nothing moves the slider', async ({ page }, testInfo) => {
  await stubSupabase(page, { tables: { transactions: closedMonthsOfHistory() } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, '/planning');
  const saving = page.getByRole('slider', { name: 'Save each month' });
  const answer = page.locator('.pl-answer');
  const before = { text: await answer.textContent(), box: await saving.boundingBox() };
  const y = before.box.y + before.box.height / 2;
  await page.mouse.move(before.box.x + before.box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(before.box.x + before.box.width * 0.75, y, { steps: 5 });
  await page.mouse.move(before.box.x + before.box.width * 0.95, y, { steps: 5 });
  await expect(answer).not.toHaveText(before.text);
  expect((await saving.boundingBox()).y, 'the slider stays where it was').toBe(before.box.y);
  await page.mouse.up();
  await page.screenshot({ path: testInfo.outputPath('plan-dragged.png'), fullPage: true });
  expect((await horizontalOverflow(page)).documentOverflow).toBe(false);
  await page.getByRole('button', { name: 'Put everything back' }).click();
  await expect(answer).toHaveText(before.text);
});

// Planning on a phone (Planning audit, 3.16): Plan stacks its figures over
// the chart, and the goal tables scroll inside their cards rather than
// pushing the page sideways (the revamp, phase 6).
test('phone: Plan stacks, and the goal tables stay inside the page', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'phone layout only');
  const later = { ...data.goals[1], id: 'dddddddd-0000-4000-8000-000000000009', name: 'Education fund', target_amount: 400000, target_date: `${new Date().getFullYear() + 12}-06-30`, priority: 2 };
  await stubSupabase(page, { tables: { transactions: closedMonthsOfHistory(), goals: [...data.goals, later] } });
  await gotoReady(page, '/planning');

  const year = await page.locator('.pl-stop-l').boundingBox();
  const chart = await page.locator('.pl-stop-r').boundingBox();
  expect(chart.y, 'the chart sits under the stop year').toBeGreaterThan(year.y + year.height - 1);
  expect((await horizontalOverflow(page)).documentOverflow).toBe(false);

  await page.getByRole('button', { name: 'Goals & debts', exact: true }).first().click();
  // The goal tables scroll inside their cards on a phone, not the page.
  await expect(page.getByText('Education fund')).toBeVisible();
  await page.locator('.gd-goals').screenshot({ path: testInfo.outputPath('goals-table-mobile.png') });
  expect((await horizontalOverflow(page)).documentOverflow).toBe(false);
});

// The goal and debt drawers (the revamp, phase 6b): the foot spans the
// drawer, Delete on the left and Save on the right, and the fields keep
// their spacing (the fresh review of 6b found neither styled).
test('goal and debt drawers: the foot spans the drawer, and the fields keep their spacing', async ({ page }) => {
  await stubSupabase(page);
  for (const path of ['/planning?tab=goals&goal=dddddddd-0000-4000-8000-000000000002', '/planning?tab=goals&debt=a1a1a1a1-0000-4000-8000-000000000001']) {
    await gotoReady(page, path);
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await drawer.evaluate((d) => Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)));
    const box = await drawer.boundingBox();
    const save = await drawer.getByRole('button', { name: 'Save changes' }).boundingBox();
    const del = await drawer.getByRole('button', { name: 'Delete' }).boundingBox();
    expect(box.x + box.width - (save.x + save.width), `Save sits at the right on ${path}`).toBeLessThan(40);
    expect(del.x - box.x, `Delete sits at the left on ${path}`).toBeLessThan(40);
    const name = await drawer.getByLabel('Name', { exact: true }).boundingBox();
    const target = await drawer.locator('.te-hero-row').boundingBox();
    expect(name.y - (target.y + target.height), `the fields are spaced on ${path}`).toBeGreaterThan(12);
  }
});

// A goal or debt's avatar sits beside its name, never above it, even in a
// narrow window and with a long name (the avatar wrapped onto its own line
// when the name column was squeezed).
test('goals and debts: the avatar stays beside a long name in a narrow window', async ({ page }) => {
  const long = { ...data.goals[1], id: 'dddddddd-0000-4000-8000-000000000009', name: 'A goal with a name long enough to wrap in its column', priority: 2 };
  await stubSupabase(page, { tables: { goals: [...data.goals, long] } });
  await page.setViewportSize({ width: 1008, height: 700 });
  await gotoReady(page, '/planning?tab=goals');
  for (const row of await page.locator('.gd-row').all()) {
    const avatar = await row.locator('.ds-avatar').first().boundingBox();
    const name = await row.locator('.gd-name').first().boundingBox();
    expect(name.x, 'the name starts to the right of its avatar').toBeGreaterThan(avatar.x + avatar.width - 1);
    expect(avatar.y + avatar.height / 2, 'the avatar is level with its name').toBeGreaterThan(name.y);
    expect(avatar.y + avatar.height / 2).toBeLessThan(name.y + name.height + 24);
  }
});

// At a laptop width (1280px, a 1920px screen at 150%) the goal and debt
// tables fit their cards without a scrollbar, and each number's header sits
// over its numbers at the right.
test('goals and debts: the tables fit at 1280px and number headers line up', async ({ page }) => {
  await stubSupabase(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoReady(page, '/planning?tab=goals');
  const tables = await page.evaluate(() => [...document.querySelectorAll('.gd .ds-table-wrap')].map((wrap) => {
    const table = wrap.querySelector('table');
    const row = table.querySelector('tbody tr');
    const right = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; };
    // A header wider than its column spills out to the right and stops
    // lining up, so this also catches a column too narrow for its header.
    const offsets = [...table.querySelectorAll('thead th')].map((th, i) => (th.classList.contains('gd-num') && row?.children[i] ? Math.abs(right(th) - right(row.children[i])) : 0));
    return { overflow: wrap.scrollWidth - wrap.clientWidth, worst: Math.max(...offsets) };
  }));
  expect(tables.length).toBeGreaterThan(0);
  for (const t of tables) {
    expect(t.overflow, 'the table fits its card').toBeLessThanOrEqual(0);
    expect(t.worst, 'a number header sits over its numbers').toBeLessThan(1);
  }
});

// A debt's Payments tab (opened through its address, `&view=payments`) lists
// what was filed under its payment category, with the totals, inside the
// drawer and without scrolling sideways.
test('a debt lists its payments on its Payments tab', async ({ page }, testInfo) => {
  const debt = { ...data.debts[0], payment_category_id: ids.C_GROCERIES };
  await stubSupabase(page, { tables: { debts: [debt] } });
  await gotoReady(page, `/planning?tab=goals&debt=${debt.id}&view=payments`);
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('tab', { name: 'Payments' })).toHaveAttribute('aria-selected', 'true');
  await expect(drawer.getByText('Paid so far')).toBeVisible();
  const rows = drawer.locator('.gd-pay-table tbody tr');
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(drawer.getByRole('link', { name: /See them in Activity, under Groceries/ })).toBeVisible();
  const wrap = await drawer.locator('.gd-payments .ds-table-wrap').evaluate((w) => w.scrollWidth - w.clientWidth);
  expect(wrap, 'the payments fit the drawer').toBeLessThanOrEqual(0);
  await drawer.screenshot({ path: testInfo.outputPath('debt-payments.png') });
});

// A tab chosen after scrolling down another starts at its own top: a debt's
// Payments, opened from the bottom of its long Details, opened part way down
// its list of payments.
test('a drawer tab starts at its top after scrolling down another', async ({ page }) => {
  const debt = { ...data.debts[0], payment_category_id: ids.C_GROCERIES };
  const paid = Array.from({ length: 12 }, (_, i) => ({ ...data.transactions[0], id: `eeeeeeee-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`, amount: -2193, category_id: ids.C_GROCERIES, is_split: false, transaction_splits: [], occurred_at: `2026-${String((i % 11) + 1).padStart(2, '0')}-03` }));
  await stubSupabase(page, { tables: { debts: [debt], transactions: [...data.transactions, ...paid] } });
  await page.setViewportSize({ width: 1280, height: 600 });
  await gotoReady(page, `/planning?tab=goals&debt=${debt.id}`);
  const body = page.locator('.ds-drawer-body');
  await body.evaluate((b) => {
    b.scrollTop = b.scrollHeight;
  });
  expect(await body.evaluate((b) => b.scrollTop), 'Details scrolls').toBeGreaterThan(0);
  await page.getByRole('tab', { name: 'Payments' }).click();
  await expect(page.getByText('Paid so far')).toBeVisible();
  expect(await body.evaluate((b) => b.scrollHeight > b.clientHeight), 'the payments are long enough to scroll').toBe(true);
  expect(await body.evaluate((b) => b.scrollTop), 'Payments starts at its top').toBe(0);
});

// Spending: a month, a group and a day are each one click, and the page
// answers to all three. It must stay inside the window, with no column or day
// cut off.
test('Spending follows the month, the group and the day chosen', async ({ page }, testInfo) => {
  await stubSupabase(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoReady(page, '/money?tab=spending');
  await expect(page.locator('.ds-cols-hit')).toHaveCount(12);
  await expect(page.locator('.ds-cols-hit').last()).toHaveAttribute('aria-pressed', 'true');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, 'nothing runs off the side').toBeLessThanOrEqual(0);
  const group = page.locator('.sp-where .gr-group').first();
  await group.click();
  await expect(page).toHaveURL(/tab=spending&group=/);
  await expect(page.getByRole('heading', { name: /, twelve months$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Show all spending' }).click();
  await expect(page).toHaveURL(/tab=spending$/);
  const day = page.locator('.sp-day:has(.sp-day-v)').first();
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.sp-shops .gr-item').first().click();
  await expect(page.getByRole('dialog', { name: 'Edit transaction' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: testInfo.outputPath('spending.png'), fullPage: true });
  // The month before, from its column; this month stays there to go back to.
  await page.locator('.ds-cols-hit').nth(10).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  await page.locator('.ds-cols-hit').last().click();
  await expect(page).toHaveURL(/tab=spending$/);
});

// An editor drawer is a modal in fact: it takes focus, Tab stays inside it,
// and closing it gives focus back to what opened it (lib/useDrawerFocus.js).
test('a drawer holds keyboard focus and gives it back', async ({ page }) => {
  await stubSupabase(page);
  await gotoReady(page, '/planning?tab=debt');
  const opener = page.getByRole('button', { name: '+ Debt', exact: true });
  await opener.focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Add a debt' });
  await expect(drawer).toBeFocused();
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
    expect(await drawer.evaluate((d) => d.contains(document.activeElement)), `Tab ${i + 1} left the drawer`).toBe(true);
  }
  await drawer.getByRole('button', { name: 'Close' }).click();
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
});

test('theme toggle switches and the page stays readable', async ({ page }) => {
  await stubSupabase(page);
  await gotoReady(page, '/');
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // The theme sits in the account menu at the foot of the sidebar (the
  // revamp). It must be there: every check used to sit inside "if there is
  // one", so the test passed with no toggle at all (round 2 of the outside
  // review).
  const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const other = current === 'dark' ? 'Light' : 'Dark';
  const back = current === 'dark' ? 'Dark' : 'Light';
  await pickInShell(page, 'Theme', other);
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(other.toLowerCase());
  const after = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(after, 'theme toggle did not change the background').not.toBe(before);
  const text = await page.evaluate(() => getComputedStyle(document.body).color);
  expect(text, 'body text colour unset after theme switch').toBeTruthy();
  // And back.
  await pickInShell(page, 'Theme', back);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(before);
});

// The Content-Security-Policy (scripts/csp.mjs) ships in the build this suite
// serves, so every test above fails if the policy blocks something the app
// needs on the screens it opens: the browser reports each blocked load as a
// console error. That covers only what the fixtures make the app load, which
// is why the receipt-photo test below exists. This one proves the policy is
// enforced at all, rather than present and inert.
test('the Content-Security-Policy is in force: an injected script does not run', async ({ page }) => {
  await stubSupabase(page);
  const violations = [];
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) violations.push(m.text()); });
  await gotoReady(page, '/');

  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__injected = true';
    document.head.appendChild(script);
    return window.__injected === true;
  });
  expect(ran, 'an inline script injected into the page ran').toBe(false);
  expect(violations.length, 'the blocked script was not reported as a policy violation').toBeGreaterThan(0);

  // The app's own requests are not blocked: it reached the stubbed Supabase
  // origin the build was made against, and rendered.
  await expect(page.locator('.om-main')).toBeVisible();
});

// The QR code library is a chunk of its own (vite.config.js), for the Telegram
// link drawer alone. Inside the vendor chunk every page fetched it. Collects
// each fetch of it by this page.
function watchQrChunk(page) {
  const qr = readdirSync(new URL('../dist/assets', import.meta.url)).find((file) => /^qr-.+\.js$/.test(file));
  expect(qr, 'the build has no QR code chunk of its own').toBeTruthy();
  const fetched = [];
  page.on('request', (request) => { if (request.url().endsWith(`/assets/${qr}`)) fetched.push(new URL(request.url()).pathname); });
  return fetched;
}

test('the QR code chunk is not fetched by a screen without the Telegram link drawer', async ({ page }) => {
  const fetched = watchQrChunk(page);
  await stubSupabase(page);
  for (const route of ROUTES) await gotoReady(page, route.path);
  await gotoReady(page, '/settings?tab=telegram');
  expect(fetched).toEqual([]);
});

// Had the chunk failed to load, the drawer would sit on its empty box and
// nothing here would have noticed (SHR-453).
test("a member's link drawer draws its QR code, and fetches the chunk once", async ({ page }) => {
  const errors = watchErrors(page);
  const fetched = watchQrChunk(page);
  await stubSupabase(page, { rpc: { generate_telegram_link_code: '0123456789abcdef0123456789abcdef' } });
  await gotoReady(page, '/settings?tab=telegram');
  await page.getByRole('button', { name: 'Link Sam' }).click();

  const drawer = page.getByRole('dialog', { name: 'Link Sam' });
  await expect(drawer.getByRole('link', { name: 'Open Telegram' }), 'the build has no bot name: set VITE_TELEGRAM_BOT for it (AGENTS.md, "Checks before pushing")').toBeVisible();
  const code = drawer.getByRole('img', { name: 'QR code to open Telegram' });
  await expect(code).toBeVisible();
  await expect(code.locator('path'), 'the QR code has no squares').toHaveAttribute('d', /^(M\d+ \d+h1v1h-1z){100,}$/);
  expect(fetched).toHaveLength(1);
  expect(errors, 'console/page errors in the link drawer').toEqual([]);
});

// A receipt photo in the Inbox is an <img> from a signed Storage URL on the
// Supabase origin, not the app's. The policy above once blocked it while every
// test passed, because no fixture had a photo; this one does.
test('the Inbox shows a receipt photo under the Content-Security-Policy', async ({ page }) => {
  const errors = watchErrors(page);
  const [entry] = data.intake;
  await stubSupabase(page, { tables: { intake: [{ ...entry, photo_path: 'receipts/receipt.png' }] } });
  // A 1x1 PNG, served for the signed URL the Inbox asks for.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route('**/storage/v1/object/sign/telegram-receipts/**', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ json: { signedURL: '/object/sign/telegram-receipts/receipts/receipt.png?token=t' } })
      : route.fulfill({ status: 200, contentType: 'image/png', body: png }));

  await gotoReady(page, '/inbox');
  const photo = page.getByRole('img', { name: 'Receipt' });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img) => img.complete && img.naturalWidth), { message: 'the receipt image never loaded' }).toBe(1);
  expect(errors, 'console/page errors in the Inbox').toEqual([]);
});
