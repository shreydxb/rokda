# The production token stays on main: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no CI job that runs a pull request's code can read the production Supabase secrets; Edge Function drift is still caught on `main`, daily and in the release check.

**Architecture:** the function comparison moves out of `ci.yml` into its own workflow that runs only on `main` (push, schedule, by hand), behind a GitHub environment `production` limited to `main`. Branch mode, which existed only for pull requests, is deleted from the comparison.

**Tech Stack:** GitHub Actions, Node 22 scripts, Vitest, bash.

**Spec:** `docs/superpowers/specs/2026-12-16-ci-token-main-only-design.md`

## Global Constraints

- Environment name: `production`. Secrets in it: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_URL`.
- Job name kept exactly: `deployed Edge Functions match this commit`.
- Supabase CLI pinned: `npx --yes supabase@3.6.0`.
- `AWAIT_DEPLOY_SECONDS`: `300` on a push to `main`, `0` on the daily and manual runs. `PARITY_BASE_REF`: `HEAD~1` always. Checkout `fetch-depth: 2`.
- No `cache: npm` and no `npm ci` in the function job (it runs no project packages).
- Public repository: no private names or figures in code, docs or commits.

## Review Focus

1. A pull request that edits a workflow to ask for `environment: production` must get no secrets: rests on the owner's branch rule, so the owner checklist must say "deployment branches: `main` only", and the docs must say a pull request gets nothing.
2. A daily run long after a function deploy must not wait 300 s: `AWAIT_DEPLOY_SECONDS` keyed on `github.event_name == 'push'`, not on the ref.
3. A run with no credentials on `main` fails rather than passes: the script already exits 1 without them; the workflow step calls it directly, with no "not checked" branch left.
4. The old `--branch` flag passed by hand is ignored and the comparison is the strict one: no code path reads it after Task 1.
5. Merging this pull request while the ruleset still requires the moved check blocks the merge: the owner checklist puts the ruleset change before the merge.

---

### Task 1: Delete branch mode from the comparison

**Files:**
- Modify: `scripts/compare-functions.mjs` (`compare`, `isBlocking`, CLI block)
- Modify: `scripts/compare-functions.test.mjs`
- Modify: `scripts/verify-function-parity.test.mjs`

**Interfaces:**
- Produces: `compare({ repo, deployedManifests, deployedSlugs, declared, deployedState, requireDeployed, baseDeclared })`, with no `branch` option; rows carry no `sourceParityAdvisory` or `configChangeAdvisory`. `isBlocking`: `pending` always blocks, `stale-deployment` always blocks.

- [ ] **Step 1: Change the tests.** In `compare-functions.test.mjs`: delete "does not block a branch, as a source difference does not"; delete the `describe('branch mode: …')` block's branch-only cases but keep "blocks a stale deployment on the deployed line" (without the `branch` argument) under the parity tests; delete `describe('branch mode excuses being undeployed, and nothing else')` except its drift / not-serving / orphan / unreadable cases, which move to an `isBlocking` describe using a stale row with no advisory flag; delete "ignores an advisory difference on a branch". In `verify-function-parity.test.mjs`: delete "does not block a branch that makes it"; drop `'--branch'` from the other two calls and rename "fails at once even on a branch" to "fails at once". Remove `branch` from the `rowFor` helper.
- [ ] **Step 2: Run** `npx vitest run scripts/compare-functions.test.mjs scripts/verify-function-parity.test.mjs` — expected PASS (deletion only; branch-free behaviour is unchanged).
- [ ] **Step 3: Remove branch mode** from `compare-functions.mjs`: the `branch` parameter and its doc lines, both advisory fields, their two checks in `isBlocking` and their comment, `--branch` in the CLI and usage line, the branch summary and branch variants of the stale and pending messages.
- [ ] **Step 4: Run** the same command plus `grep -n 'branch\b\|Advisory' scripts/compare-functions.mjs` — tests PASS; grep shows no branch-mode code.
- [ ] **Step 5: Commit** "Function check: delete branch mode (SHR-413)".

### Task 2: Pin the Supabase CLI

**Files:**
- Modify: `scripts/verify-function-parity.sh:28`
- Test: `scripts/verify-function-parity.test.mjs`

- [ ] **Step 1: Write the failing test** `it('pins the Supabase CLI it runs with the token', …)`: read `scripts/verify-function-parity.sh`, expect it to match `/SUPABASE_CLI:-npx --yes supabase@\d+\.\d+\.\d+\}/`.
- [ ] **Step 2: Run** it — FAIL.
- [ ] **Step 3:** default becomes `npx --yes supabase@3.6.0`, with a one-line comment why (the job holds the token).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** "Function check: pin the Supabase CLI (SHR-413)".

### Task 3: Move the function check to a main-only workflow

**Files:**
- Create: `.github/workflows/functions.yml`
- Modify: `.github/workflows/ci.yml` (delete the `functions` job; `release` job gets `environment: production`)

- [ ] **Step 1: Write `functions.yml`.** `name: Edge Functions`; `on: push: branches: [main]`, `schedule: - cron: '23 4 * * *'`, `workflow_dispatch:`; `permissions: contents: read`; `concurrency: group: functions-${{ github.sha }}`, no cancel. One job, key `functions`, `name: deployed Edge Functions match this commit`, `runs-on: ubuntu-latest`, `environment: production`, env per Global Constraints. Steps: checkout (`fetch-depth: 2`), setup-node 22, `run: npm run verify:functions`. Header comment: the rule (no job that runs a pull request's code holds a production secret; the environment only `main` may use; why pull requests no longer check production), and the moved comments on the deploy race and on what blocks.
- [ ] **Step 2: Edit `ci.yml`:** delete the `functions` job and its comments; add `environment: production` to `release` with a one-line comment; add a line under the header saying pull request jobs hold no production secret and where the function check went.
- [ ] **Step 3: Verify** `node -e "for (const f of ['ci','functions']) require('yaml').parse(require('fs').readFileSync('.github/workflows/'+f+'.yml','utf8'))"` (or `python3 -c 'import yaml…'` if `yaml` is not installed) — no error; `grep -n 'secrets\.' .github/workflows/*.yml` — Supabase secrets appear only in `functions.yml` and the `release` job.
- [ ] **Step 4: Commit** "CI: the function check runs only on main, behind the production environment (SHR-413)".

### Task 4: Docs

**Files:**
- Modify: `docs/environments.md` (parity table and `--branch` bullet, the "not checked" paragraph, "Running it", required contexts list)
- Modify: `docs/main-ruleset.json` (drop the context)
- Modify: `docs/decisions.md` (new section at the end of the area plus its index link under "Security, release and operations")

- [ ] **Step 1:** `environments.md`: table row `stale-deployment` blocks: **yes**; replace the `--branch` bullet with where the check runs (push, daily, by hand) and why not on pull requests; "not checked" paragraph: a missing token fails, there is no other case; "CI reads both from the `production` environment, which only `main` may use"; required contexts list without the function check, with a sentence why.
- [ ] **Step 2:** `main-ruleset.json`: remove `{"context": "deployed Edge Functions match this commit"}`.
- [ ] **Step 3:** `decisions.md` section "The production token never meets a pull request's code (SHR-413)": the finding, the two approaches, the choice and its cost (drift found after a merge or within a day, not before), the environment, the pinned CLI, branch mode gone. Link from the index.
- [ ] **Step 4: Verify** `node -e "JSON.parse(require('fs').readFileSync('docs/main-ruleset.json','utf8'))"` and `node scripts/check-private.mjs --base origin/main` — both clean.
- [ ] **Step 5: Commit** "Docs: the production token stays on main (SHR-413)".

### Task 5: Checks, pull request, Linear

- [ ] Run the checks in `AGENTS.md` "Checks before pushing" (eslint, vitest, build, Playwright, privacy), output to the scratchpad.
- [ ] Push; open the pull request with the template, `Refs SHR-413`.
- [ ] On SHR-413: replace the third "Done when" with the chosen rule; add the owner checklist (create environment `production`, deployment branches `main` only; add the three secrets; delete the three repository secrets; remove the required check from the live ruleset **before** merging; after merge, run "Edge Functions" by hand and see it green); "Where it stands" line; status In Review.
- [ ] On SHR-429: a comment noting `PRIVATE_WORDS` reaches the pull request's own `check-private.mjs`.
- [ ] Run the `reviewer` agent (Opus) on the pull request; post its review on SHR-413; answer each finding.
