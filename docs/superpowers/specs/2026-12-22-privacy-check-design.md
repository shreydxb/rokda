# The privacy check: no word list, no pass (SHR-429)

Approved by the owner on 22 Dec 2026.

## Why

The repository is public, and the privacy check is what stops a private word
from landing in it. It could report "ok" without having looked: with no word
list it printed a note and passed, and it skipped some added text without
saying so. It also ran the pull request's own copy of the script, in a job
that had already installed the pull request's packages, with the list loaded.

## Approaches

1. **Refuse forks (chosen).** GitHub gives a fork's pull request no
   repository secrets, so with "no list, no pass" its check fails, and the
   owner doesn't merge it. Every pull request so far came from this repository. Whoever can
   push a branch here is trusted with the list.
2. **Check forks from a second workflow** that runs from `main` after CI and
   reports back. It would cover forks, and keep the list from branches here
   too, but it needs a workflow with write access, reports late, and guards
   against contributors the project doesn't have.

## Design

- **A job of its own**, `nothing private in the change`, on pull requests
  only. It installs nothing and runs `main`'s copy of
  `scripts/check-private.mjs`; the pull request is only the text it reads. A
  change to the script therefore takes effect once merged.
- **`--require-words`**, which CI passes: a missing or empty list fails, and
  says why. Without the flag (a developer's machine, where the list isn't)
  it prints the note, as now.
- **Every added line is read**: in a file whose name git quotes, in a file
  `.gitattributes` marks as not diffable, and after an added line that starts
  with `++ `. Added after the review: text saved as UTF-16, and the names of
  added and renamed files.
- **The new check is required** in the `main` ruleset, an owner step before
  the merge.

Not in scope: what is on the word list, and the kinds of file skipped on
purpose (lock files, images, PDFs, fonts).

— Claude Code · 22 Dec 2026
