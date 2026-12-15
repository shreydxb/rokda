import { describe, expect, it } from 'vitest';
import { checkRunsUrl, cloudflareVerdict, isEntryPoint } from './wait-for-cloudflare.mjs';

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

describe('isEntryPoint', () => {
  it('recognises the script run from a path with a space in it', () => {
    expect(isEntryPoint('file:///tmp/a%20b/wait-for-cloudflare.mjs', '/tmp/a b/wait-for-cloudflare.mjs')).toBe(true);
  });

  it('is false when the module is imported by another script', () => {
    expect(isEntryPoint('file:///tmp/wait-for-cloudflare.mjs', '/tmp/other.mjs')).toBe(false);
  });
});
