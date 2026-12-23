import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRunsUrl, cloudflareVerdict, waitForDeploy } from './wait-for-cloudflare.mjs';

const run = (over = {}) => ({
  name: 'Cloudflare Pages',
  app: { slug: 'cloudflare-workers-and-pages' },
  status: 'completed',
  conclusion: 'success',
  started_at: '2026-12-15T12:00:00Z',
  ...over,
});

describe('cloudflareVerdict', () => {
  it('is missing when Cloudflare has not reported on the commit', () => {
    expect(cloudflareVerdict([])).toBe('missing');
  });

  it('counts only the Cloudflare app, not another check with the same name', () => {
    expect(cloudflareVerdict([run({ app: { slug: 'someone-else' } })])).toBe('missing');
  });

  it('is pending while the deploy is still running', () => {
    expect(cloudflareVerdict([run({ status: 'in_progress', conclusion: null })])).toBe('pending');
  });

  it('is success once the deploy succeeded', () => {
    expect(cloudflareVerdict([run()])).toBe('success');
  });

  it('is failure for a failed, cancelled or timed-out deploy', () => {
    for (const conclusion of ['failure', 'cancelled', 'timed_out']) {
      expect(cloudflareVerdict([run({ conclusion })])).toBe('failure');
    }
  });

  it('lets the latest deploy of the commit decide', () => {
    const older = run({ conclusion: 'failure', started_at: '2026-12-15T12:00:00Z' });
    const newer = run({ conclusion: 'success', started_at: '2026-12-15T12:05:00Z' });
    expect(cloudflareVerdict([newer, older])).toBe('success');
    expect(cloudflareVerdict([older, newer])).toBe('success');
  });
});

// What Cloudflare actually posts (seen on main, 15 Dec 2026): a "Building" run
// that is never completed, then a separate completed "Deployed successfully"
// run that started later.
describe('cloudflareVerdict with what Cloudflare really posts', () => {
  const building = (at) => run({ status: 'in_progress', conclusion: null, started_at: at });
  const deployed = (at) => run({ started_at: at });

  it('is success when the deploy run follows its abandoned building run', () => {
    expect(cloudflareVerdict([building('2026-12-15T12:02:29Z'), deployed('2026-12-15T12:02:46Z')])).toBe('success');
  });

  it('is pending when a retried deploy has started after an earlier success', () => {
    expect(cloudflareVerdict([deployed('2026-12-15T12:02:46Z'), building('2026-12-15T12:10:00Z')])).toBe('pending');
  });
});

describe('checkRunsUrl', () => {
  it('asks for every Cloudflare run on the commit, not only GitHub\'s latest', () => {
    const url = new URL(checkRunsUrl('owner/repo', 'abc123'));
    expect(url.pathname).toBe('/repos/owner/repo/commits/abc123/check-runs');
    expect(url.searchParams.get('check_name')).toBe('Cloudflare Pages');
    expect(url.searchParams.get('filter')).toBe('all');
  });
});

// SHR-409: one bad answer from GitHub failed the release check at once, though
// the next look, 15 seconds later, would have found the deploy.
describe('waitForDeploy', () => {
  const reports = (...runs) => () => Response.json({ check_runs: runs });
  const refuses = (status, headers) => () => new Response('{}', { status, headers });

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // GitHub gives each answer in turn, and the last one from then on.
  async function wait(...answers) {
    let asked = 0;
    vi.stubGlobal('fetch', async () => answers[Math.min(asked++, answers.length - 1)]());
    const done = waitForDeploy({ repo: 'owner/repo', sha: 'abc1234def', token: 'token', waitSeconds: 60 });
    await vi.runAllTimersAsync();
    return { ...(await done), asked };
  }

  it('says the commit is deployed once Cloudflare reports it', async () => {
    expect(await wait(reports(), reports(run()))).toEqual({ ok: true, message: 'Cloudflare Pages deployed abc1234.', asked: 2 });
  });

  it('stops at once when the deploy failed', async () => {
    expect(await wait(reports(run({ conclusion: 'failure' })))).toMatchObject({ ok: false, message: expect.stringContaining('deploy of abc1234 failed'), asked: 1 });
  });

  it.each([
    ['GitHub is having trouble', refuses(502)],
    ['GitHub asks for fewer requests', refuses(429)],
    ['the hourly limit is spent', refuses(403, { 'x-ratelimit-remaining': '0' })],
    ['GitHub says when to come back', refuses(403, { 'retry-after': '60' })],
    ['GitHub cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
    ['the answer is cut short', () => new Response('{"check_runs": [')],
  ])('asks again when %s', async (_, answer) => {
    expect(await wait(answer, answer, reports(run()))).toMatchObject({ ok: true, asked: 3 });
  });

  it.each([401, 403, 404])('stops at once on a %i, which asking again will not change', async (status) => {
    expect(await wait(refuses(status))).toMatchObject({ ok: false, message: expect.stringContaining(`GitHub answered ${status}`), asked: 1 });
  });

  it('fails at the deadline when GitHub never answered, and does not blame Cloudflare', async () => {
    const { ok, message, asked } = await wait(refuses(502));
    expect({ ok, asked }).toEqual({ ok: false, asked: 5 });
    expect(message).toContain('GitHub answered 502');
    expect(message).not.toContain('never reported');
  });

  it('fails at the deadline when Cloudflare never reported, whatever went wrong before', async () => {
    const { ok, message } = await wait(refuses(502), reports());
    expect(ok).toBe(false);
    expect(message).toContain('Cloudflare Pages never reported');
    expect(message).not.toContain('502');
  });
});

// "ten" became a deadline that never comes, so the job ran until GitHub ended it.
describe('CLOUDFLARE_WAIT_SECONDS', () => {
  it.each(['ten', '10m', '-1', ' '])('refuses "%s" rather than waiting for ever', (value) => {
    const { status, stderr } = spawnSync(process.execPath, ['scripts/wait-for-cloudflare.mjs', 'abc1234def'], {
      encoding: 'utf8',
      env: { GITHUB_TOKEN: 'token', GITHUB_REPOSITORY: 'owner/repo', CLOUDFLARE_WAIT_SECONDS: value },
      timeout: 4_000,
    });
    expect(stderr).toContain('CLOUDFLARE_WAIT_SECONDS');
    expect(status).toBe(2);
  });
});
