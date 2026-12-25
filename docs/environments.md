# Environments

Every QA handoff names the exact commit, preview URL, and database it was
verified against. This file records what those names refer to.

## Application

| Role | Where | Notes |
| --- | --- | --- |
| Production | The household's own domain (a subdomain, named in the Cloudflare dashboard, not here) | Cloudflare Pages behind Cloudflare Access; builds every push to `main`; see "Cloudflare Pages" below |
| Cloudflare default | https://rokda-home.pages.dev | The same Pages project, behind the same Access lock |
| Retired | https://rokda-app.netlify.app | Netlify, retired in October 2026: the site is deleted, and `netlify.toml` with it |
| Retired | https://shreydxb.github.io/rokda/ | GitHub Pages, retired in October 2026: its workflow is gone, and the site is unpublished in the repository's settings |
| Preview | None, by decision | Branch previews would run unreviewed code against the household's data; see "No isolated preview environment" below |

The correction build identifies itself in the sidebar footer (`build <short sha>`,
full commit and build time in the tooltip). Cloudflare Pages supplies
`CF_PAGES_COMMIT_SHA`, which `vite.config.js` reads; no extra configuration is
required for the SHA to appear.

Before enabling preview or dev branch builds, configure their Supabase variables
to use an isolated synthetic-data database. Cloudflare's Preview environment
has variables of its own; it must never inherit the household's. An absent GitHub check alone does not establish why a preview is missing.

### Netlify (retired)

Netlify was the main host until October 2026. Its free plan's credits allowed
about twenty production deploys a month, and when they ran out the site stopped
publishing and sat on an old build. Its site is deleted, and `netlify.toml` and
the script that skipped unneeded builds went with it (`docs/decisions.md`,
"Cloudflare only").

### Cloudflare Pages

The only host since October 2026 (`docs/decisions.md`, "Cloudflare Pages as a
third host", "One locked address" and "Cloudflare only"). Its free tier allows
500 builds a month with no bandwidth charge for a static site. The project is
`rokda-home`.

`npm run build:cloudflare` builds and checks the bundle (`verify:build`). The
response headers are in `public/_headers`, which Vite copies into the build;
`verify:build` fails a build without them, and `scripts/headers.test.mjs` pins
every value.
Deep links (`/money`, `/settings?tab=…`) need no rule: with no `404.html` in
the build, Pages serves `index.html` for any path that is not a file. The
browser suite passes in full against Cloudflare's local Pages server
(`wrangler pages dev dist --port 4173`, which `playwright.config.js` reuses).

Setting it up (Cloudflare dashboard; done once by the owner):

1. A Cloudflare account with a passkey or an authenticator app.
2. Workers & Pages → Create → Pages → Connect to Git → `shreydxb/rokda`.
   Production branch `main`.
3. Build command `npm run build:cloudflare`; output directory `dist`;
   framework preset None.
4. Environment variables (Production): `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (the public anon key and URL, not
   secrets), and `NODE_VERSION` = `22`, as CI uses. Optionally
   `VITE_TELEGRAM_BOT`, the bot's username without the @: Settings ->
   Telegram's link drawer then offers Open Telegram and a QR code, and gives
   the code alone without it.
5. Settings → Builds → Branch control: preview branches **None**. A preview of
   an unmerged branch would run unreviewed code against the household's live
   database.
6. After the first deploy, open the site: the sidebar's `build <sha>` should
   be the latest `main`, and the response headers should include
   `x-frame-options: DENY` and `strict-transport-security`.

Cloudflare builds on every push to `main`, not after CI. `main` only takes
pull requests whose required checks passed on a head that was up to date with
it (`docs/main-ruleset.json`), so what it builds has already passed CI. Each
deploy posts a "Cloudflare Pages" check run on its commit; the release job
("production matches main") waits for it and fails if the deploy failed or
never reported (`scripts/wait-for-cloudflare.mjs`).

### The household's domain and Cloudflare Access

The household reaches Rokda on a subdomain of its own domain, registered at
Cloudflare. This file does not name it: the repository is public, and the
domain carries a household member's name. The dashboard is the record.

- **Custom domain:** Workers & Pages → `rokda-home` → Custom domains. Cloudflare
  added the DNS record and issues the certificate.
- **Access:** Zero Trust (Free plan) → Access controls → Applications → `Rokda`,
  a self-hosted application on that subdomain. Its one policy, `Household`,
  allows only the listed household email addresses, with a one-time PIN sent
  by email and a one-week session. A second member's address is added in
  Access controls → Policies → `Household`. The cookie is HTTP-only, bound and
  SameSite Lax.
- **What Access covers:** every address the project answers on, through
  three applications. `Rokda` covers the household's subdomain, and
  `rokda-home.pages.dev` covers that exact hostname; both use `Household`. The
  per-build addresses (`*.rokda-home.pages.dev`) are covered by the application
  Pages creates itself (Workers & Pages → `rokda-home` → Settings → Preview
  access → Restrict previews), whose policy, `Allow Members - Cloudflare
  Pages`, allows the Cloudflare account's own email; Pages manages it, so its
  policy cannot be swapped for `Household`. A second member does not need it.
- **What Access does not cover:** the data. It gates the app's code: the
  browser still talks to Supabase directly, where the household rules and the
  authenticator code apply as before.

### Build environment variables

`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`) are
required to *build*, not only to run. Vite inlines them, so without them the
top-level throw in `src/lib/supabaseClient.js` folds to a constant, the bundler
eliminates every statement after it, and `npm run build` reports success while
emitting a vendor-only chunk that renders nothing. `npm run verify:build`
asserts the application actually survived into the bundle; CI runs it after
every build with placeholder values.

## Database

| Role | Supabase project | Ref |
| --- | --- | --- |
| Live household data | `rokda` | `erggbzbbutsvhleqcddq` |
| Older, superseded | `our-rokda` | `wrxqgfbolryveivgdjia` |
| Paused, superseded | `our-money` | `azvoxekvcdngnmasossy` (INACTIVE) |

The live project has **no Supabase development branches**. A Git branch is not a
separate database: work on `claude/**` still points at whatever
`VITE_SUPABASE_URL` is configured for the build.

### No isolated preview environment (decided 15 Dec 2026)

Write, retry and concurrency behaviour never runs against the household's
records. It is covered without a hosted test database:

- the database suites build a fresh Postgres from `supabase/migrations/` in
  CI and run the behaviour, row-level security (as a signed-in user) and
  concurrency cases (`fresh database from supabase/migrations`);
- the browser checks run every screen against a stubbed Supabase that can
  also fail reads and saves;
- unit and screen tests cover the money logic in `src/lib/` and the screens.

A second Supabase project for previews was considered and declined: on the
free plan it pauses after a week idle, so previews would meet a sleeping
database, and its schema and synthetic data would need keeping in step.
`docs/decisions.md`, "What must pass before a merge, and what proves a
release".

## Migrations

`supabase/migrations/` is the repository's history, and its filenames now carry
the same version identifiers as the applied migrations on
`erggbzbbutsvhleqcddq`. `docs/migration-reconciliation.md` records how that was
established and what the comparison found.

```bash
npm run compare:migrations   # repository vs docs/applied-migrations.json
npm run verify:migrations    # build a throwaway database from the migrations
```

`verify:migrations` needs a PostgreSQL to talk to (libpq environment: PGHOST,
PGPORT, PGUSER). It creates and drops its own database and never touches an
existing one. CI runs both against a PostgreSQL 17 service container.

## Edge Functions — environment secrets

Three values the functions read at runtime are set on the platform, per
project, and are in no dump, no repository and not in the vault either. They
were missing from the recovery runbook entirely until QA #1 — the functions
deploy and run fine without them, and every outbound call fails.

| secret | without it |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | the bot cannot send a single message |
| `OPENROUTER_API_KEY` | every parse and every question falls back to "check the Inbox" |
| `TWELVEDATA_API_KEY` | the nightly price refresh fetches nothing and holdings quietly stop moving |
| `APP_URL` (optional) | the bot's "Open Inbox" button is left off; set it to the app's https address, with no trailing path |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform and
must not be set by hand.

The secret the nightly jobs send to `price-refresh` and `fd-accrual` is not
one of these. It lives in the vault (`scheduler_secret`), where both the jobs
and the functions read it, so there is one copy to keep right
(`docs/decisions.md`, "The nightly jobs carry their own secret").

Nothing in CI can check these: reading them back is not something the
Management API offers, and a check that could read them would be a check that
could leak them. They are verified by use — see the rehearsal checklist in
`docs/backup-restore.md` §5, which is the only thing that actually exercises
all three.

## Edge Functions — deployment parity

The 10 September QA re-run found `telegram-webhook` running an 8 September
build while `main` had moved on: the deployed bundle was missing the
`alerts_enabled` filter on budget alerts and carried a copy of the shared
recurring helper that ignored `interval_count`. It had been that way for five
days with CI green throughout, because CI compared the repository against
itself and never against production.

`npm run verify:functions` closes that. It answers one question — *are the
Edge Functions running in production the ones in this commit?* — in both
directions:

| state | meaning | blocks? |
| --- | --- | --- |
| `in-sync` | deployed source matches this commit | no |
| `stale-deployment` | deployed, but the source differs | **yes** |
| `orphan-deployment` | deployed with no source in this repository | **yes** |
| `not-deployed` | in this repository, never deployed | no, until `--require-deployed` (see below) |
| `unreadable` | deployed, but its source could not be downloaded | **yes** |

It runs only on `main` (`.github/workflows/functions.yml`): after each push,
once a day at 04:23 UTC, and by hand (Actions → Edge Functions → Run
workflow). It reads production with the management token, and no job that
runs a pull request's code may hold that token (SHR-413): on a pull request
GitHub runs the workflow files and scripts as the pull request has them. So a
pull request does not check production at all; drift is found after the next
merge, the next morning, or by the release check. Until 16 December a
`--branch` mode ran it on pull requests, with the pull request's own script
and the token loaded.

`npm run verify:release` passes `--require-deployed` after a deploy: a function
`supabase/config.toml` declares must actually be live, and the platform must
say how it is served. If its list leaves out a declared function's
`verify_jwt` or `status`, the check fails rather than passing on the source
alone; the row reads `verify_jwt=? (not reported)` or `status=? (not
reported)`, and the summary counts them.

The flag softens nothing else. An orphan deployment, a function the platform is
not serving, an unreadable one, and `verify_jwt` disagreeing with
`supabase/config.toml` all block in every mode: they are statements about
production.

### Waiting for a deploy that is in flight (SHR-304)

On `main` the Supabase GitHub integration deploys a pushed function at about
the moment CI starts, so the first comparison can read the previous build. It
did for #38 and #40 on 24 September. Each time `main` went red with nothing
wrong, and GitHub Pages, which publishes only after CI succeeds, stayed a
release behind until the job was re-run by hand.

So `compare-functions.mjs` exits **3** when the *only* thing blocking is a
stale deployment, or a `verify_jwt` this commit changes that production still
has as the previous commit's `config.toml` declared (`PARITY_BASE_REF`, which
`functions.yml` and the release job both set). That means served, and nothing
else wrong anywhere. `verify-function-parity.sh` then re-fetches and
re-compares every 20 seconds, for up to `AWAIT_DEPLOY_SECONDS`, and only if
this commit changed something under `supabase/functions` or
`supabase/config.toml`. CI sets that to 300 seconds on a push to `main` and 0
on the daily and manual runs, when nothing is on its way. The rules that keep this from hiding real problems:

- A commit that changed no function gets no wait. With nothing on its way, a
  stale deployment is the 8 September drift, and it fails at once.
- Drift that is still there when the time runs out is a failure, not a delay.
- An orphan, an unreadable or unserved function, `verify_jwt` drift, a
  required function that isn't deployed, or one whose `verify_jwt` or
  `status` the platform did not report in release mode is never waited out,
  even when a stale function shows up alongside it.
- Without `HEAD~1` (a depth-1 checkout) the script can't tell whether the
  commit changed a function, so it doesn't wait. Both CI jobs check out with
  `fetch-depth: 2`.

`scripts/verify-function-parity.test.mjs` runs the real script against stand-ins
for the Management API and the CLI and covers each of these cases.

Both directions are needed. Source → deployment is the drift above.
Deployment → source is the other half: when this was written
`telegram-setup-check` and `deploy-test-scratch` were both live in production
and present in no commit anywhere, so a check that only asked "is `main`
deployed?" would have passed while those ran.

### No snapshot, on purpose

There is deliberately no committed record of deployed state. A snapshot is the
failure this check exists to catch: `docs/applied-migrations.json` silently
covered 32 of 38 migrations and made six live migrations read as "awaiting
deployment" while the summary said `0 drifting`. Deployed state is one API
call, so it is always fetched fresh and there is nothing to go stale.

For the same reason, *not checked* never reads as *passed*. Without
credentials the script exits non-zero rather than skipping, so a run that
could not read production fails.

### What it compares

A function is its entrypoint plus the transitive closure of its **relative**
imports — `jsr:`, `npm:` and `https:` specifiers are resolved by the Deno
runtime and are not files this repository controls. Paths are canonicalised
relative to the entrypoint's own directory, because the two sides genuinely
differ in layout: the repository keeps the entrypoint at `<slug>/index.ts`
while the platform reports CLI-deployed functions at `<slug>/source/index.ts`
with `_shared` nested beside it. Keyed from the functions root, every path
would differ and an identical deployment would read as drift.

### Running it

```
SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=erggbzbbutsvhleqcddq npm run verify:functions
```

CI reads both, and the release job's `SUPABASE_DB_URL`, from the
`production` environment (Settings → Environments), whose deployment
branches are `main` only. GitHub refuses that environment to a job on any
other ref, so a pull request that edits a workflow to ask for it gets
nothing. There are no repository secrets of these names. The comparison
itself (`scripts/compare-functions.mjs`) is pure and unit-tested; the fetching
lives in `scripts/verify-function-parity.sh`, the same split as
`compare-migrations.mjs` and `verify-migrations.sh`.

## Production's live definitions and scheduled jobs

The outside review (F-02) found the release check one step short again. A
matching migration history proves the right scripts ran on production, not
that production still defines what they made: a function replaced in the
dashboard, or a policy dropped in the SQL editor, leaves the history as it
was. So `npm run verify:release` does two more things after the functions.

- **The live catalog.** `scripts/fresh-catalog.sh` builds a database from this
  commit (the platform shim, then every migration) and
  `scripts/catalog-fingerprint.sql` lists what it defines in `public` and
  `private`: every function, column (type, default, not null, generated,
  identity), constraint, index, policy, trigger (with whether it is switched
  on), view and row-security switch, each with an md5 of its definition as
  Postgres reads it back. From `storage` it takes the receipt photos' policy
  and bucket, which a migration makes, and whether `storage.objects` and
  `storage.buckets` enforce row-level security. It lists every scheduled
  job: its schedule, whether it is active, and its command with the
  project's address set aside (the next check reads the address). And it
  lists what signed-out (`anon`) and signed-in (`authenticated`) callers,
  and the `service_role` the bot and the jobs use, may do: execute each
  function; select, insert, update and delete on each table and on
  `storage.objects`; use each schema. The shim grants what Supabase grants by
  default (execute on `public`'s functions to all three; the storage tables
  with RLS on), so a fresh build and production agree. The same query runs
  on production, and
  `scripts/compare-catalog.mjs` names each object missing, extra or defined
  differently. Only names are printed, because CI logs here are public.

  Three rules keep it from differing for nothing. Line endings are read as
  `\n`: 53 of production's functions were applied from an editor that saved
  `\r\n`. The query fixes its own `search_path`, inside a transaction so a
  pooled connection keeps it, because Postgres qualifies names in a
  definition by what the caller's path can see. And NOT NULL is read from
  the column only, since Postgres 18 also lists it as a constraint. With
  these, production and a fresh build matched on all 1,610 objects on 11
  November 2026, the service role's access, receipt storage and the
  scheduled jobs included. `scripts/catalog-fingerprint.test.sh`, in the
  migrations job, changes a copy of a fresh build in twenty-one ways and
  checks each is either ignored or named: line endings, two callers' search
  paths, an edited body, an aggregate, a trigger switched off, a function and
  a table opened to `anon`, the receipt policy dropped, the bucket made
  public, an identity column loosened, the service role refused the scheduler
  secret, a function it has by default, or saving to receipt storage, RLS
  switched off on receipt storage, signed-out callers refused the storage
  schema, and a scheduled job pointed elsewhere, rescheduled, stripped of its
  query, switched off, or added by hand.

  Not compared, so not proved: owners and raw grants (the platform sets them
  differently from a plain Postgres; what they allow is compared above),
  TRUNCATE, REFERENCES and TRIGGER privileges (Supabase grants all three to
  `anon` and `authenticated` on every table, which the shim does not copy),
  sequences, table storage options, index validity, comments, publication
  membership, and anything in other schemas, such as triggers on `auth`.

  Postgres prints definitions in its own major's words, so the release job
  runs on `ubuntu-24.04` (Postgres 16) rather than `ubuntu-latest`, and logs
  both servers' versions; 16 and production's 17 print this schema
  identically. Moving either is a change to compare first. The fresh build
  refuses any server whose pg_cron is not the 0.1 test stub, so a recovery
  shell pointed at a real project cannot build a database there.
- **The scheduled jobs' address and secret.** `scripts/verify-cron-targets.sql`,
  the recovery runbook's check, runs against production with this project's
  URL: all five jobs call this project and carry their authentication, and
  the vault's scheduler secret is long enough and its Telegram secret is
  set (only their lengths are read). What each job runs and when
  is compared with the fresh build above.

Both read production over `SUPABASE_DB_URL` through
`scripts/production-psql.mjs`, which passes the password to psql in
`PGPASSWORD`, redacts it from anything printed, and refuses a connection to
another project than `SUPABASE_PROJECT_REF`. **A connection string's
password must be letters and digits, or percent-encoded** (`@` as `%40`, `/`
as `%2F`, `:` as `%3A`, `%` as `%25`). A string that doesn't split cleanly
into a user, a password and a host, and rebuild to exactly itself, is
refused with a message that repeats none of it: an unencoded `@`, `/`, `:`
or space in the password, a `%00`, a missing password, a password in the query
(`?password=`) rather than before the `@`, a keyword string, anything but a
`postgres://` URL, or a line break around it. A psql failure is
reported from psql's own output, never from the command line, which holds
the URL. Before any other step, the release job also masks the password on
its own in the log (`scripts/mask-db-password.mjs`), since GitHub hides only
the whole saved string. The release job installs a local
Postgres with the pg_cron/pg_net stand-ins for the fresh build
(`scripts/ci-postgres.sh`, shared with the migrations job), and the script
fails if it has none rather than skipping the comparison.

## Reading the live migration ledger

`npm run export:migrations` and `npm run verify:release` both need to read
`supabase_migrations.schema_migrations` from the live project. There are two
transports, and which one is available is not a matter of preference.

The Management API's `POST /v1/projects/{ref}/database/query/read-only` was the
first choice and does not work here. Its first real run returned:

```
403 {"message":"Your account does not have the necessary privileges to access this endpoint."}
```

from the same `SUPABASE_ACCESS_TOKEN` that lists and downloads Edge Functions
without trouble. The database-query endpoints need a grant this token does not
have, and that is account-level — not something this repository can fix.

So the preferred transport is a **direct connection**, via `SUPABASE_DB_URL`:
the same connection string `docs/backup-restore.md` §3 already uses for
`pg_dump` (Dashboard → Connect → Session pooler). It is also the better one on
the merits — it returns each migration's SQL in full, so the content
fingerprint keeps meaning something, where a versions-only endpoint would
degrade the check to name matching, which is exactly what QA-12 was written to
stop trusting.

The Management API path is kept as a fallback for a project whose token does
have the grant. `export-applied-migrations.mjs` prefers `SUPABASE_DB_URL` when
it is set and falls back to the token; with neither, it fails rather than
writing a snapshot nobody read from a database.

## Deploying an Edge Function

**Something already deploys them on a push to `main`, and it is not in this
repository.** On 20 September all three functions went from v34/v61/v28 to
v35/v62/v29 with one shared `updated_at`, about a minute after `ac4d164`
merged. No workflow here did it, and a manual deploy attempted at the same
moment failed with a 403. The Supabase GitHub integration — the same one that
posts the "Supabase Preview" check — is the only remaining candidate.

That is inference from timing, not something confirmed against the
integration's own settings. **Confirm it in the Supabase dashboard
(Integrations → GitHub) before relying on it**, because two things follow from
it that matter:

1. Nobody has to deploy by hand, and a merge to `main` is a production
   deployment. `npm run verify:functions` on `main` is what tells you it
   landed — it went green on `ac4d164` once that deploy completed.
2. It is unknown whether that path applies `supabase/config.toml`.
   `telegram-webhook` is still `verify_jwt = false` afterwards, but that is
   equally consistent with the platform having preserved the existing setting
   rather than reading the file. If it does not read the file, `config.toml` is
   not enforcing anything and the `verify_jwt` comparison in
   `compare-functions.mjs` is guarding a value nothing sets. Worth settling,
   since deploying `telegram-webhook` with JWT verification on 401s every
   Telegram call at the gateway and presents as a Telegram outage.

   The scheduler-secret change settles it: it turns `verify_jwt` off for
   `price-refresh` and `fd-accrual`, and `verify:functions` on `main` reports
   whether the deploy applied that. If it did not, set it in the dashboard
   (Edge Functions → the function → Details → Enforce JWT verification off),
   only once the new code is live, and record here that the integration
   ignores `config.toml`.

A manual `deploy-functions.yml` workflow existed briefly and was removed: it
was built on the belief that nothing deployed automatically, and it could not
work anyway, because `SUPABASE_ACCESS_TOKEN` is read-scoped (see below). If a
manual path is ever needed, the CLI form is
`npx supabase functions deploy <slug> --project-ref <ref>` run from a checkout,
which does apply `config.toml`.

### What the CI token can and cannot do

`SUPABASE_ACCESS_TOKEN` is **read-scoped**. It lists and downloads Edge
Functions — which is all `npm run verify:functions` needs — and it is refused,
with a 403 naming account privileges, for both deploying a function and
querying the database. That single limitation is why `npm run verify:release`
needs `SUPABASE_DB_URL` rather than going through the Management API.

## Release gating

Two things decide whether a commit can reach users: whether publishing waits
for verification, and whether anything can reach `main` without being verified
at all. The first is solved in the workflows; the second is a repository
setting, and settings that live only in a web UI are exactly the kind of thing
that drifts silently. `docs/main-ruleset.json` is that setting written down.

### Publishing waits for CI (GitHub Pages, retired)

GitHub Pages was retired in October 2026 and its workflow deleted; this records
how it was gated, for any host that publishes from CI again.

`.github/workflows/pages.yml` triggered on `workflow_run` of CI, not on `push`.
Both used to fire on a push to `main` and ran in parallel, so they raced: on the
merge of #7, Pages finished at 15:46:54 and CI at 15:47:03 -- the site published
nine seconds before the tests meant to gate it. Harmless only because CI passed.

Two details carry the guarantee, and both are easy to lose in a refactor:

- The checkout is pinned to `github.event.workflow_run.head_sha`. A
  `workflow_run` workflow does NOT check out the commit that was verified; it
  defaults to the tip of the default branch, which by then may be a later,
  unverified commit.
- `VITE_COMMIT_SHA` uses that same `head_sha`. It is embedded in the bundle and
  is how a QA pass identifies which build a host is serving, so `github.sha`
  there would stamp the artifact with a commit it was not built from.

`workflow_dispatch` remains and deliberately does not consult CI -- it is the
"Netlify is out of minutes, publish now" escape hatch Pages exists for. The run
summary records which of the two paths published.

Verified on the merge of #8: CI finished at 16:26:03 and the Pages run started
at 16:26:05, with `event: workflow_run`.

### `main` accepts only verified merges

Recorded in `docs/main-ruleset.json`: a repository ruleset targeting the default
branch that restricts deletions, blocks force pushes, requires a pull request,
and requires the six CI checks listed below.

Three choices in it are deliberate rather than defaults:

- **Zero required approvals.** A pull request is required, but no approval is.
  The sole owner cannot approve their own pull request, so any higher number
  would make the branch unmergeable rather than more reviewed.
- **No bypass actors.** It applies to repository admins too. An exception for
  the only admin is the same as no rule, and "prevent an accidental direct push
  to `main`" is most of the point.
- **Strict / up to date.** A branch must carry current `main` before it merges,
  so a green result cannot be one that never saw what it is merging into.

Apply it with credentials that carry repository administration rights:

```
gh api --method POST repos/shreydxb/rokda/rulesets --input docs/main-ruleset.json
```

or Settings -> Rules -> Rulesets -> New branch ruleset, which takes the same
fields. Confirm afterwards with `gh api repos/shreydxb/rokda/rulesets`; an empty
array means nothing is enforced, whatever this file says.

The required contexts must match the CI job names exactly:
`install / lint / test / build`, `fresh database from supabase/migrations`,
`Edge Functions type-check and handler tests`, `browser checks (Playwright,
desktop)`, `migrations applied to production` (these last three since 15 Dec
2026) and `nothing private in the change` (since 22 Dec 2026, SHR-429; it
reads the repository secret `PRIVATE_WORDS`, the owner's private word list,
and fails without it).
`deployed Edge Functions match this commit` left the list on 16 Dec
2026: it runs only on `main` (SHR-413), so a pull request never reports it. Check what GitHub enforces
with `gh api repos/shreydxb/rokda/rulesets/23318829`. A context named here but never
reported blocks every merge; a job renamed in `ci.yml` without being renamed
here stops gating silently, which is the worse of the two failures.

The host's checks are deliberately not required: Cloudflare builds only `main`,
so it never reports on a pull request, and requiring it would block every
merge. (Netlify's, while it was a host, concluded `neutral`, which is not
success, so the same held.)

## Leaked password protection: not available, not forgotten

The security advisor flags `auth_leaked_password_protection` on every run. It
stays flagged, deliberately.

Supabase's own documentation is explicit: *"Leaked password protection is
available on the Pro Plan and above."* The `our-money` organisation is on the
free plan, so the setting is not switched off — it does not exist to switch.
Looking for it in the dashboard and failing to find it is the expected outcome,
and worth writing down so the next person does not go hunting again.

What it would buy is rejection of passwords known to appear in breach corpora,
via HaveIBeenPwned. This project has exactly one login. A password manager
produces the same outcome for that one account at no cost, which is why the
plan is not being upgraded for this alone.

What IS available on the free plan, on the same settings page
(Authentication → Sign In / Providers → Email), and worth setting:

- a minimum password length above the 8-character default;
- required character classes — digits, lower and uppercase, symbols.

Revisit if the household ever grows past people who can be told to use a
password manager, or if the project moves to Pro for another reason.

## Auth settings that live in the dashboard

`supabase/config.toml` records these, but the Supabase GitHub integration is
not known to apply its `[auth]` section to production, so the dashboard is
what is live. Check them there after any change to sign-in:

| Setting | Where | Value |
| --- | --- | --- |
| Allow new users to sign up | Authentication → Sign In / Providers | Off |
| Site URL | Authentication → URL Configuration | `https://` + the household's subdomain, the main address |
| Redirect URLs | Authentication → URL Configuration | the household's subdomain `/**`, `https://rokda-home.pages.dev/**` |
| Reset Password email | Authentication → Emails → Templates | the default link, `{{ .ConfirmationURL }}` |
| Exposed schemas | Project Settings → Data API | `public`, `graphql_public` (never `private`) |

A reset redirect that is not on the Redirect URLs list is not an error:
Supabase sends the link to the Site URL instead, and it quietly lands
somewhere else. A template that builds its link from `{{ .SiteURL }}` ignores
the redirect altogether. Logins are added under Authentication → Users → Add
user (or Invite user), which works with sign-ups off.
