# The production token stays on main (SHR-413)

Short design, agreed in the session of 16 Dec 2026.

## Why

CI's `functions` job runs on pull requests, checks out the proposed change
and runs its own `scripts/verify-function-parity.sh` with the production
Supabase management token in its environment. A pull request, or a package it
pulls in, could change that script and read the token. And because the token
is a plain repository secret, a pull request could equally add a line to
`ci.yml` itself that prints it: on a pull request GitHub runs the workflow
file from the pull request.

## Goals

- No job that runs a pull request's code can read `SUPABASE_ACCESS_TOKEN`,
  `SUPABASE_PROJECT_REF` or `SUPABASE_DB_URL`, even if the pull request edits
  the workflow.
- Drift between production's Edge Functions and `main` is still found: on
  every push to `main`, once a day, and by the release check.

## Not goals

- The token's own scope and the repository's protections (SHR-397).
- `PRIVATE_WORDS` in the privacy step, which has the same shape on a smaller
  scale: noted on SHR-429.

## Approaches

- **A. A trusted check on each pull request** (`pull_request_target`, running
  `main`'s code and reading the pull request's files as data). Keeps a
  pre-merge drift gate, but GitHub has blocked that trigger by default in
  public repositories since 2 Dec 2026; it needs an owner opt-in, and the
  pull request adding it cannot run it on itself.
- **B. The token only on `main`** (chosen). Pull requests stop checking
  production at all. Less code, no discouraged trigger. Drift turns `main`
  red after a merge, a day, or in the release check, rather than blocking a
  pull request beforehand.

The owner chose B. It replaces the issue's third "Done when" (a pull request
checking only its own functions as advisory): pull requests no longer report
on production, so none can pass over drift.

## Design

1. **An environment the pull requests cannot use.** A GitHub environment
   `production`, whose deployment branches are `main` only, holds the three
   secrets; the repository secrets of those names are deleted. GitHub refuses
   the environment to any job whose ref is not `main`, so a pull request that
   edits a workflow to ask for it gets nothing. (Owner steps, on the issue.)
2. **The function check moves to its own workflow**,
   `.github/workflows/functions.yml`: on a push to `main`, daily, and by
   hand. It keeps its job name and uses `environment: production`. It waits
   for an in-flight deploy only on a push (`AWAIT_DEPLOY_SECONDS` 300 there, 0
   on the daily and manual runs), and compares `verify_jwt` with `HEAD~1` as
   it does on `main` today. A run with no credentials fails.
3. **The release job** in `ci.yml` also uses `environment: production`.
4. **Branch mode goes.** `--branch` in `compare-functions.mjs`, and the
   advisory flags it set, existed only for pull requests. Deleted with their
   tests; every remaining rule is unchanged.
5. **The Supabase CLI is pinned** (`npx --yes supabase@3.6.0`), so the job
   holding the token never runs whatever was published to npm that morning.
6. **The required checks lose `deployed Edge Functions match this commit`**:
   `docs/main-ruleset.json` and `docs/environments.md` say so, and the owner
   removes it from the live ruleset before this pull request merges, since
   the pull request no longer reports it.
7. **Docs:** `docs/environments.md` (the parity section, secrets, required
   checks) and a section in `docs/decisions.md`. The workflow comment states
   the rule: no job that runs a pull request's code holds a production
   secret.

## Left to the builder

The cron minute, and the wording of comments and docs.

— Claude Code · 16 Dec 2026
