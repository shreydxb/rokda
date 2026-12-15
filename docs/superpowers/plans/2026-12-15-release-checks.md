# Release checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make CI enforce "apply the migration, then merge", prove the merged site is live, and require every test job before a merge.

**Architecture:** A new pull-request job runs the existing `compare-migrations --require-applied` against the committed ledger. A small, tested Node script reads GitHub's check runs and waits for Cloudflare's "Cloudflare Pages" check on the release commit; the release job runs it. The `main` ruleset gains the missing required checks.

**Tech Stack:** GitHub Actions, Node 22 (ESM, built-in `fetch`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-release-checks-design.md`

## Global Constraints

- The new check is named exactly `migrations applied to production`.
- The browser job is renamed exactly `browser checks (Playwright, desktop)`.
- The Cloudflare check run's name is exactly `Cloudflare Pages`; its GitHub app slug is `cloudflare-workers-and-pages`.
- No new secrets. The Cloudflare wait uses the workflow's `GITHUB_TOKEN`.
- Comments explain why, in full sentences (AGENTS.md, "Code").

## Review Focus

1. Cloudflare's check never appears (a build skipped or the app disconnected): the wait must time out and fail, never pass.
2. Cloudflare's check appears more than once for a commit (a retried deploy): the latest one decides.
3. Cloudflare's check is still running when first read: keep waiting rather than fail.
4. A pull request with no migration changes: the new check passes at once.
5. A check from another app named "Cloudflare Pages": only the Cloudflare app's run counts.

---

### Task 1: The Cloudflare deploy verdict, and the release job waiting on it

**Files:**
- Create: `scripts/wait-for-cloudflare.mjs`
- Test: `scripts/wait-for-cloudflare.test.mjs`
- Modify: `.github/workflows/ci.yml` (release job)

**Interfaces:**
- Produces: `export function cloudflareVerdict(checkRuns)` → `'success' | 'failure' | 'pending' | 'missing'`, where `checkRuns` is the GitHub API's `check_runs` array.
- Produces: CLI `node scripts/wait-for-cloudflare.mjs <sha>` that reads `GITHUB_TOKEN` and `GITHUB_REPOSITORY`. It polls every 15 s for up to `CLOUDFLARE_WAIT_SECONDS` (default 600), and exits 0 on success, or 1 on failure or timeout, with a message saying which.

- [ ] **Step 1: Write the failing tests** in `scripts/wait-for-cloudflare.test.mjs`:
  - `missing` for `[]` and for a run named `Cloudflare Pages` whose `app.slug` is something else.
  - `pending` for `{ name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'in_progress', conclusion: null }`.
  - `success` for status `completed` with conclusion `success`.
  - `failure` for conclusion `failure`, `cancelled` or `timed_out`.
  - With two Cloudflare runs, the one with the later `started_at` decides: an older `failure` and a newer `success` gives `success`.
- [ ] **Step 2: Run** `npx vitest run scripts/wait-for-cloudflare.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `cloudflareVerdict` and the CLI, polling `GET /repos/{repo}/commits/{sha}/check-runs?check_name=Cloudflare%20Pages`. Only the CLI does I/O; the verdict function is pure.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Wire into the release job.** Add `permissions: { contents: read, checks: read }`. Add a step after "Verify production is running this commit": `Cloudflare is serving this commit`, running `node scripts/wait-for-cloudflare.mjs "$GITHUB_SHA"` with `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`.
- [ ] **Step 6: Commit.**

### Task 2: The migrations-applied check, and the job rename

**Files:**
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `node scripts/compare-migrations.mjs docs/applied-migrations.json --strict --require-applied` (existing; exits 1 while a migration is pending).

- [ ] **Step 1: Add a job** `applied` named `migrations applied to production`, `if: github.event_name == 'pull_request'`. It checks out, sets up Node 22 and runs `npm ci`, then runs the command above. On failure it prints a `::error::` line: "This pull request adds a migration production does not have yet. It merges after 'apply and merge': apply it, record it in docs/applied-migrations.json, push (AGENTS.md, Production)."
- [ ] **Step 2: Rename** the `browser` job to `browser checks (Playwright, desktop)`.
- [ ] **Step 3: Validate** the workflow parses: `npx --yes yaml-lint .github/workflows/ci.yml`, or `node -e` with the `yaml` package if installed. Then run the command from Step 1 locally on this branch. Expected: exit 0, "0 awaiting deployment".
- [ ] **Step 4: Commit.**

### Task 3: Required checks, docs and the decision

**Files:**
- Modify: `docs/main-ruleset.json`, `docs/environments.md`, `docs/decisions.md`

- [ ] **Step 1: Update `docs/main-ruleset.json`.** `required_status_checks` becomes the three existing contexts plus `Edge Functions type-check and handler tests`, `browser checks (Playwright, desktop)` and `migrations applied to production`.
- [ ] **Step 2: Update `docs/environments.md`.**
  - "Preview" row: no preview environment, by decision.
  - Cloudflare section: the release check waits for Cloudflare's check.
  - "Isolated environment for mutation tests" section: closed by decision, saying why.
- [ ] **Step 3: Add a section to `docs/decisions.md`**, "What must pass before a merge, and what proves a release". Add it to the index under "Security, release and operations".
- [ ] **Step 4: Run** lint, `npx vitest run` and the privacy check. Expected: all pass.
- [ ] **Step 5: Commit, push, open the pull request** (`Refs SHR-254`).
- [ ] **Step 6: After CI is green on the PR, apply the ruleset.** Run `gh api -X PUT repos/shreydxb/rokda/rulesets/23318829 --input docs/main-ruleset.json`. Only the new contexts' names must already have reported on the PR. If this is refused (403), it becomes an owner step in SHR-397.
