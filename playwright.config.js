import { defineConfig } from '@playwright/test';

// Browser QA, the gap every QA pass so far has had to report as UNTESTED.
// Unit tests render components in jsdom, which has no layout engine: it cannot
// tell you that a table overflows its viewport, that a tap target is 24px, or
// that a modal traps the page behind it. Those need a real browser.
//
// The app is served as a production build rather than the dev server, because
// the thing worth testing is what users actually get -- including the lazily
// loaded route chunks.
const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/.artifacts',
  snapshotDir: 'e2e/.artifacts/snapshots',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  // One retry in CI only. A test that needs it is still reported as "flaky" in
  // the run, not as a pass: the first test of a cold run has once failed to
  // find the Overview's content that later runs always find, and it has not
  // reproduced since. Locally a failure fails.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // A picture of the page as it was when a test failed; CI keeps it.
    screenshot: 'only-on-failure',
    // Some sandboxes ship a preinstalled Chromium pinned to a different build
    // than this Playwright expects, so `npx playwright install` is both
    // unnecessary and unavailable there. CHROMIUM_PATH points at the existing
    // binary; unset, Playwright uses its own, which is what a laptop does.
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  // Desktop only by default: the household uses Rokda on a desktop and
  // through Telegram, so new work is checked there, once. The phone layouts
  // stay as they are, and the phone run (the narrowest phone worth
  // supporting, where most layout faults show first) comes back with
  // PLAYWRIGHT_PHONE=1, for when the product is built and phones are tested
  // again (docs/decisions.md, "Desktop first; phones tested later").
  projects: [
    {
      name: 'desktop',
      use: { viewport: { width: 1280, height: 800 } },
    },
    ...(process.env.PLAYWRIGHT_PHONE
      ? [{ name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }]
      : []),
  ],
  webServer: {
    // Vite 8.4 refuses to start a second preview of the project while an
    // earlier one is still alive, which a run started straight after another
    // can meet while the first one's server is still shutting down.
    command: `npx vite preview --port ${PORT} --strictPort --bypass-lock`,
    port: PORT,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
