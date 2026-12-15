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

import { pathToFileURL } from 'node:url';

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

// Whether this module is the script node was asked to run. Comparing against
// pathToFileURL keeps a path with a space working: a plain `file://` + path
// would never match, and the gate would exit 0 having checked nothing.
export function isEntryPoint(metaUrl, argv1) {
  return Boolean(argv1) && metaUrl === pathToFileURL(argv1).href;
}

async function main(sha) {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
  if (!sha || !GITHUB_TOKEN || !GITHUB_REPOSITORY) {
    console.error('usage: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/wait-for-cloudflare.mjs <sha>');
    process.exit(2);
  }
  const waitSeconds = Number(process.env.CLOUDFLARE_WAIT_SECONDS || 600);
  const url = checkRunsUrl(GITHUB_REPOSITORY, sha);
  const deadline = Date.now() + waitSeconds * 1000;
  let verdict = 'missing';
  for (;;) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } });
    if (!res.ok) {
      console.error(`wait-for-cloudflare: GitHub answered ${res.status} reading check runs.`);
      process.exit(1);
    }
    verdict = cloudflareVerdict((await res.json()).check_runs || []);
    if (verdict === 'success') {
      console.log(`wait-for-cloudflare: Cloudflare Pages deployed ${sha.slice(0, 7)}.`);
      return;
    }
    if (verdict === 'failure') {
      console.error(`::error::Cloudflare Pages reports its deploy of ${sha.slice(0, 7)} failed. The site is not serving this commit; see the Cloudflare Pages check on the commit.`);
      process.exit(1);
    }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 15000));
  }
  const why = verdict === 'pending' ? 'was still deploying' : 'never reported on it';
  console.error(`::error::After ${waitSeconds}s Cloudflare Pages ${why}, so nothing shows the site is serving ${sha.slice(0, 7)}. Check the Cloudflare dashboard (Workers & Pages → rokda-home → Deployments).`);
  process.exit(1);
}

if (isEntryPoint(import.meta.url, process.argv[1])) main(process.argv[2]);
