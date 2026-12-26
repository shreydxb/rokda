import { test, expect } from '@playwright/test';
import { dayThisMonth, ids, stubSupabase } from './fixtures.js';

// Wealth -> Investments at the narrow end of a desktop (the revamp, phase 5b;
// its fresh review): a household holding every kind of asset and a large
// total. The header's tools, with every group, must not push the page
// sideways, and Value, the strip's hero, must keep to its own column.

const at = (day) => `${day}T09:00:00+00:00`;
const CLASSES = ['us_equity', 'uae_equity', 'india_equity', 'crypto', 'commodity', 'sukuk', 'cash'];
const holding = (n, assetClass, value) => ({
  id: `abcabcab-5555-4000-8000-00000000000${n}`, household_id: ids.HH, owner_member_id: null, is_shared: true, name: `Holding ${n}`,
  asset_class: assetClass, sector: null, currency: 'AED', value_aed: value, last_refreshed: at(dayThisMonth(1)), created_at: at(dayThisMonth(1)),
  updated_at: at(dayThisMonth(1)), quantity: 10, avg_price: value / 12, current_price: value / 10, invested_value_aed: (value * 10) / 12,
  day_change_pct: 0.4, price_symbol: null, price_provider: null, price_fetch_error: null, price_fetch_fail_count: 0,
  priced_at: at(dayThisMonth(1)), price_fetched_at: null, trades_version: 0,
});
// About 4.7 million in all: a household total in dirhams, at its largest.
const HOLDINGS = CLASSES.map((c, i) => holding(i + 1, c, i === 0 ? 4_000_000 : 100_000 + i * 1_000));

async function openInvestments(page) {
  await stubSupabase(page, { tables: { holdings: HOLDINGS } });
  await page.goto('/wealth?tab=investments', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.om-main .ov-skel')).toHaveCount(0);
  await expect(page.locator('.inv-row').first()).toBeVisible();
}

for (const width of [1100, 1280]) {
  test(`at ${width}px, every group in the header and a seven-figure total keep to the page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openInvestments(page);
    await expect(page.getByRole('group', { name: 'Which holdings' }).getByRole('button')).toHaveCount(8);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'the header pushes the page sideways').toBeLessThanOrEqual(1);

    // Each figure keeps to its own column: the hero, and the four it made
    // room against.
    const kpis = await page.locator('.ds-kpi').evaluateAll((list) =>
      list.map((k) => {
        // The text's own extent: a figure's box keeps to its column while
        // the digits spill past it.
        const range = document.createRange();
        range.selectNodeContents(k.querySelector('.ds-hero, .ds-fig'));
        return { label: k.querySelector('dt').textContent, right: range.getBoundingClientRect().right, left: k.getBoundingClientRect().left };
      }),
    );
    for (let i = 0; i < kpis.length - 1; i += 1) {
      expect(kpis[i].right, `${kpis[i].label} runs into ${kpis[i + 1].label}`).toBeLessThanOrEqual(kpis[i + 1].left);
    }
  });
}

// The map (docs/decisions.md, "The holdings are a map first"): a tile for each
// holding, all inside it, none over another, and each opens its holding.
test('the map holds every holding, and a tile opens one', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openInvestments(page);
  const map = page.getByRole('group', { name: 'Holdings by size and move' });
  const tiles = map.locator('.inv-tile');
  await expect(tiles).toHaveCount(HOLDINGS.length);
  const boxes = await tiles.evaluateAll((list) => {
    const frame = list[0].closest('.inv-map').getBoundingClientRect();
    return list.map((b) => {
      const r = b.getBoundingClientRect();
      return { l: r.left - frame.left, t: r.top - frame.top, r: r.right - frame.left, b: r.bottom - frame.top, W: frame.width, H: frame.height };
    });
  });
  for (const [i, a] of boxes.entries()) {
    expect(a.l >= -1 && a.t >= -1 && a.r <= a.W + 1 && a.b <= a.H + 1, `tile ${i} keeps inside the map`).toBe(true);
    for (const b of boxes.slice(i + 1)) expect(Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1, `tile ${i} is over another`).toBe(false);
  }
  await tiles.first().click();
  await expect(page).toHaveURL(/tab=investments&holding=/);
  await expect(page.getByRole('dialog', { name: 'Holding 1' })).toBeVisible();
});

// SHR-387: between 1,100 and 1,240 px the table took about 950 px of a card
// that had 780 to 900, and Today scrolled out of sight. Long names, dollar
// prices in six figures and a sector chip are what make it widest.
for (const width of [1100, 1190]) {
  test(`at ${width}px, all nine columns of the holdings table fit without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const wide = HOLDINGS.map((h, i) => ({ ...h, name: `Holding with a long name ${i + 1}`, currency: 'USD', quantity: 1234.5678, day_change_pct: -12.4 }));
    await stubSupabase(page, { tables: { holdings: wide } });
    await page.goto('/wealth?tab=investments', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.inv-row').first()).toBeVisible();
    const wrap = await page.locator('.inv-table').evaluate((t) => {
      const w = t.closest('.ds-table-wrap');
      return { scroll: w.scrollWidth, client: w.clientWidth };
    });
    expect(wrap.scroll, 'the table scrolls sideways').toBeLessThanOrEqual(wrap.client + 1);
  });
}
