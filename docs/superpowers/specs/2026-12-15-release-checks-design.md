# Release checks: what must pass before a merge, and what proves it is live

15 December 2026. Approved by the owner in conversation.

## Why

CI already tests every pull request thoroughly, and after each merge
"production matches main" proves the database and Edge Functions match the
commit. Four gaps remained:

1. The browser checks and the Edge Function tests ran but were not required,
   so a pull request could merge with either red.
2. Nothing enforced "apply the migration, then merge". A pull request with a
   migration not yet in production looked all green; merged first, the live
   app would ask for columns the database lacked until someone applied it,
   and only the release check after the merge would say so.
3. Nothing proved the merged site was live (outside review F-01, SHR-254).
4. A job was still named "desktop and phone", though it runs desktop only.

## Decisions

- **A separate check, "migrations applied to production"**, runs on pull
  requests: `compare-migrations --require-applied` against the committed
  ledger (`docs/applied-migrations.json`). It is red, saying the pull request
  waits for "apply and merge", while the pull request has a migration the
  ledger lacks, and green once the migration is applied and its ledger entry
  committed (the existing procedure, AGENTS.md "Production"). Being its own
  check, it says exactly that and leaves every other check green.
- **The release check waits for Cloudflare.** Cloudflare Pages posts a
  "Cloudflare Pages" check run on each `main` commit it deploys ("Deploy
  successful", with the commit). The release job waits for that check on its
  own commit and fails if it fails or never comes. No Cloudflare key or
  Access credential is needed; the GitHub token reads check runs.
- **Required checks** add the browser checks, the Edge Function tests and
  the new migrations check to the `main` ruleset, and the committed copy
  (`docs/main-ruleset.json`) is kept in step.
- **The job is renamed** "browser checks (Playwright, desktop)".
- **No isolated preview environment.** A second Supabase project for
  previews would pause after a week idle on the free plan and need its
  schema and synthetic data kept in step; the local database suites and the
  stubbed browser checks already test everything away from the household's
  data. SHR-254's last item closes by this decision.
- **Dependency alerts** are GitHub's Dependabot security alerts and updates,
  a repository setting the owner turns on, rather than scheduled update pull
  requests that would each cost a CI run.

## Approaches considered

- For F-01, reading Cloudflare's own check run (chosen) against calling
  Cloudflare's API with a token in CI, or fetching the site through Access
  with a service token. Both alternatives add secrets to maintain and prove
  nothing more: the check run is posted by Cloudflare for that commit.
- For migration order, a separate required check (chosen) against adding
  `--require-applied` to the existing migrations job, which would turn the
  whole database job red for an ordinary waiting state.

## Left to the builder

The check's exact wording and timeouts, and how the release job waits
(polling the check-runs API).
