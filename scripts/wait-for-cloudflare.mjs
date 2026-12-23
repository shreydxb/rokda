#!/usr/bin/env node
// Waits until Cloudflare Pages reports that it deployed this commit (F-01).
//
// "Production matches main" proves the database and the Edge Functions match
// the commit; nothing proved the site did. Cloudflare builds every push to
// main and posts a "Cloudflare Pages" check run on the commit when it is done
// ("Deploy successful"), so the release job waits for that run instead of
// fetching the site, which sits behind Cloudflare Access. It needs only the
// workflow's own GITHUB_TOKEN, with checks: read.
//
// A check that never comes is a failure, not a pass: a build Cloudflare
// skipped or a disconnected integration would otherwise read as a release.
//
//   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/wait-for-cloudflare.mjs <sha>

import { isEntryPoint } from './entry-point.mjs';

const CLOUDFLARE_APP = 'cloudflare-workers-and-pages';
const CHECK_NAME = 'Cloudflare Pages';

// checkRuns is the GitHub API's check_runs array for one commit. Only
// Cloudflare's own app counts, and the latest deploy of the commit decides,
// so a retried deploy that succeeded is not held back by the failed one.
export function cloudflareVerdict(checkRuns) {
  const ours = checkRuns.filter((r) => r.name === CHECK_NAME && r.app?.slug === CLOUDFLARE_APP);
  if (!ours.length) return 'missing';
  const latest = ours.reduce((a, b) => (Date.parse(b.started_at) > Date.parse(a.started_at) ? b : a));
  if (latest.status !== 'completed') return 'pending';
  return latest.conclusion === 'success' ? 'success' : 'failure';
}

// Every run, not GitHub's default "latest" view: Cloudflare posts a
// "Building" run it never completes and then a separate completed one, and
// which of a retried deploy's runs "latest" returns is not defined. With all
// of them, cloudflareVerdict decides by start time.
export function checkRunsUrl(repo, sha) {
  return `https://api.github.com/repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(CHECK_NAME)}&filter=all&per_page=100`;
}

// Passes on its own, so worth asking again: GitHub's own trouble, or its rate
// limit, which it sends as a 429 or as a 403 with one of these headers.
function isTemporary(res) {
  return res.status >= 500 || res.status === 429 || (res.status === 403 && (res.headers.has('retry-after') || res.headers.get('x-ratelimit-remaining') === '0'));
}

// { checkRuns }, or { error, temporary } when GitHub didn't give them. A
// request that hangs is given up after 30 s, so there is time to ask again.
async function readCheckRuns(url, token) {
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { error: `GitHub answered ${res.status}`, temporary: isTemporary(res) };
    return { checkRuns: (await res.json()).check_runs || [] };
  } catch (error) {
    return { error: `no usable answer from GitHub: ${error.cause?.code ?? error.message}`, temporary: true };
  }
}

export async function waitForDeploy({ repo, sha, token, waitSeconds }) {
  const commit = sha.slice(0, 7);
  const url = checkRunsUrl(repo, sha);
  const deadline = Date.now() + waitSeconds * 1000;
  for (;;) {
    const { checkRuns, error, temporary } = await readCheckRuns(url, token);
    if (error && !temporary) return { ok: false, message: `Cloudflare's report on ${commit} can't be read (${error}), so nothing shows the site is serving it.` };
    const verdict = error ? 'unread' : cloudflareVerdict(checkRuns);
    if (verdict === 'success') return { ok: true, message: `Cloudflare Pages deployed ${commit}.` };
    if (verdict === 'failure') {
      return { ok: false, message: `Cloudflare Pages reports its deploy of ${commit} failed. The site is not serving this commit; see the Cloudflare Pages check on the commit.` };
    }
    if (Date.now() >= deadline) {
      const why = { unread: `Cloudflare's report still couldn't be read (${error})`, pending: 'Cloudflare Pages was still deploying', missing: 'Cloudflare Pages never reported on it' }[verdict];
      return { ok: false, message: `After ${waitSeconds}s ${why}, so nothing shows the site is serving ${commit}. Check the Cloudflare dashboard (Workers & Pages → rokda-home → Deployments).` };
    }
    await new Promise((r) => setTimeout(r, 15000));
  }
}

async function main(sha) {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
  if (!sha || !GITHUB_TOKEN || !GITHUB_REPOSITORY) {
    console.error('usage: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/wait-for-cloudflare.mjs <sha>');
    process.exit(2);
  }
  // Anything but a number would make a deadline that never comes.
  const waitSeconds = process.env.CLOUDFLARE_WAIT_SECONDS || '600';
  if (!/^\d+$/.test(waitSeconds)) {
    console.error(`wait-for-cloudflare: CLOUDFLARE_WAIT_SECONDS must be a whole number of seconds, not "${waitSeconds}".`);
    process.exit(2);
  }
  const { ok, message } = await waitForDeploy({ repo: GITHUB_REPOSITORY, sha, token: GITHUB_TOKEN, waitSeconds: Number(waitSeconds) });
  if (ok) console.log(`wait-for-cloudflare: ${message}`);
  else console.error(`::error::${message}`);
  process.exit(ok ? 0 : 1);
}

if (isEntryPoint(import.meta.url, process.argv[1])) main(process.argv[2]);
