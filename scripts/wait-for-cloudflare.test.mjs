import { describe, expect, it } from 'vitest';
import { cloudflareVerdict } from './wait-for-cloudflare.mjs';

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
