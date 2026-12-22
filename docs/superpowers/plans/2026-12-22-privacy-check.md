# Privacy check: no word list, no pass (SHR-429) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CI's privacy check fails when it can't check, and never loads the word list in a job that runs a pull request's code.

**Architecture:** `scripts/check-private.mjs` gains a flag and a stricter diff reader; `ci.yml` runs `main`'s copy of it in a job that installs nothing.

**Tech Stack:** Node built-ins, git, vitest, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-22-privacy-check-design.md`

## Global Constraints

- Job name, exactly: `nothing private in the change` (the ruleset matches it).
- Flag, exactly: `--require-words`.
- Without the flag, a missing list still passes with the note.

## Review Focus

- A list of only separators or words under three letters counts as empty.
- "\ No newline at end of file" between a removed and an added line doesn't end the hunk.
- A file name with a space (git adds a tab after it) still matches the skipped extensions.
- A deleted file adds nothing.

### Task 1: the script

**Files:** Modify `scripts/check-private.mjs`; test `scripts/check-private.test.mjs`.

**Interfaces:** `addedLines(diff: string) -> [{ file, line, text }]` is unchanged in shape. The CLI gains `--require-words`.

- [ ] **Step 1:** Tests that run the CLI as a process, from a copy in a folder with a space, in a temporary git repository: finds a listed word (exit 1); with `--require-words` fails on an unset, empty and separators-only list and names `PRIVATE_WORDS`; without it passes with the note; finds the word in a file named with an accent, in one marked `-diff`, and after a `++ ` line.
- [ ] **Step 2:** `addedLines` unit tests for the Review Focus lines.
- [ ] **Step 3:** Run `npx vitest run scripts/check-private.test.mjs`; the new cases fail (the path-with-a-space case passes: SHR-425 fixed it).
- [ ] **Step 4:** Implement: `addedLines` counts each hunk's lines from its `@@` header; `git diff` gets `--text --no-textconv` and `core.quotePath=false`.
- [ ] **Step 5:** Run again; all pass. Commit.

### Task 2: CI and the docs

**Files:** Modify `.github/workflows/ci.yml`, `docs/main-ruleset.json`, `docs/environments.md` (required checks), `docs/decisions.md` (section and index).

- [ ] **Step 1:** Move the step out of `verify` into the new job: checkout two commits deep without saved credentials, `git show HEAD^1:scripts/check-private.mjs` to `$RUNNER_TEMP`, run it with `--base HEAD^1 --require-words`.
- [ ] **Step 2:** Add the check to the ruleset file and the docs.
- [ ] **Step 3:** Run the job's commands locally on a merge commit, then "Checks before pushing". Commit, push, open the pull request, and read the new job's log: it must not say `PRIVATE_WORDS is not set`.
