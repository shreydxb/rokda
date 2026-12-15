# Ways of working: where each fact lives, and how agents keep it current

15 December 2026. Decided on the owner's behalf after a design discussion.

## Why

Rokda is built mostly by Claude, with other AI tools now and then (a second
model for review, with or without access to GitHub and Linear). Each session
starts cold. Until now the same facts lived in several places (the repo's
docs, Linear documents, handover pages, issue descriptions), so sessions
spent time rediscovering, opened duplicate issues, and left statuses that
said a thing was in progress or done when it wasn't.

## Goals

- Any agent, connected or working from a cloned repo, can tell what is
  built, why, what is open, and where to write what it does.
- One home for each kind of fact, so nothing has to be kept in step by hand.
- Clear authorship: who (which person or which tool) wrote each item.
- Nothing private reaches the public repository.

Non-goals: an orchestration framework, a sync job between Linear and the
repo, a process heavier than one person's project needs.

## Approaches considered

- **A. The repo is the knowledge base; Linear is the work queue and anything
  private.** Docs change in the same pull request as the code, so they
  cannot drift, and a cloned-repo agent still sees what is built and why.
  **Chosen.**
- B. Linear is the knowledge base. Reads well, but a cloned-repo agent is
  blind and the pages drift from the code.
- C. The repo is the source, mirrored into Linear after each merge. Two
  copies of everything, and a sync job and a key in CI to maintain.

## Where each fact lives

| Fact | Home |
|---|---|
| What the app does | `docs/features.md` |
| Why it works that way | `docs/decisions.md` (an index by area at the top) |
| How an agent works here | `AGENTS.md` (read by every tool; `CLAUDE.md` imports it) |
| A feature's design and build plan | `docs/superpowers/specs/`, `docs/superpowers/plans/` |
| Environments, recovery, the second login | `docs/environments.md`, `docs/backup-restore.md`, `docs/second-member.md` |
| What's next, in progress, blocked | Linear issues, project "Rokda" |
| Steps only the owner can take | Linear issues |
| Private how-tos, reviews, unfixed weaknesses, household figures | Linear (documents or issue comments) |
| The household's own plan | The app (Planning → Notes) |
| The data | Supabase; never copied into the repo or Linear text |

## Decisions

- `AGENTS.md` holds every rule; `CLAUDE.md` is a pointer plus the few notes
  that only apply to Claude Code. Tool-specific files never repeat rules.
- One issue template, one progress-comment form, one review form, all in
  `AGENTS.md`. Every text an agent writes in Linear ends with a sign-off
  naming the tool, the date and, where there is one, the session link.
- Issues carry a "Source" label (Owner, Claude, Review) besides their type.
  The QA labels from September are retired.
- Pull requests reference issues with "Refs SHR-n", never a closing word;
  the agent closes the issue after the change is merged, applied and
  checked live.
- Linear documents: a "Start here" page, private runbooks, and reviews
  attached to their issues. The five area summaries, the September QA
  pages, the v6 pages and the 2 Nov handover are retired; the handover's
  statement-import procedure becomes a private runbook.
- `docs/ideas.md` becomes Backlog issues; the 6 September QA handoff file
  goes (git history keeps it). `decisions.md` stays one file so existing
  links keep working, with an index by area at the top.
- Linear auto-archives issues closed for a month, and no longer auto-closes
  quiet ones.
- A CI check fails a pull request that adds a secret, a personal email
  address, or a word from a private list kept as a repository secret.

## Left to the builder

The wording of `AGENTS.md`, the exact patterns the privacy check matches,
and how the decisions index groups its 173 sections.
