# Working on Rokda

Rokda is one household's finance app: a React screen app, a Supabase
database, and a Telegram bot. These are the rules for every agent that works
on it, whichever tool it runs in. Tool-specific files (`CLAUDE.md` and the
like) point here and add nothing that contradicts it.

## Where each fact lives

Look a fact up in its home; never keep a second copy elsewhere.

| Fact | Home |
|---|---|
| What the app does, screen by screen | `docs/features.md` |
| Why it works that way | `docs/decisions.md` (start from its index by area) |
| A feature's design, and its build plan | `docs/superpowers/specs/`, `docs/superpowers/plans/` |
| Environments, hosts, secrets' names | `docs/environments.md` |
| Backups and recovery | `docs/backup-restore.md` |
| What's next, in progress or blocked | Linear, project "Rokda" (team Shreyash) |
| Steps only the owner can take | Linear issues |
| Private how-tos, reviews, household figures | Linear documents and issue comments |
| The household's own plan | The app, Planning → Notes |
| The data | Supabase. Never copied into the repo or into Linear text |

Linear's "Start here" document lists the open work and the private
runbooks. Specs and plans are records of the time they were written; where a
later decision in `docs/decisions.md` disagrees, the decision wins.

## The repository is public

Nothing private goes into code, tests, docs, commits, branch names or pull
request text:

- no real names, email addresses, account or card numbers, balances,
  salaries or any household figure;
- no keys, tokens or passwords, and no unfixed weakness described in detail;
- fixtures use generic names ("Partner", "Bank card") and round numbers.

The privacy check in CI (`scripts/check-private.mjs`) fails a pull request
that adds a secret, a personal email address or a word from the owner's
private list. If a fact is private, it belongs in Linear.

## Sessions

A session starts with no memory of earlier chats; what was written down (this
repository and Linear) is the only memory. Anything decided or raised in a
chat and not recorded is lost to the next session.

**Starting.** "Start here" is enough. The owner may add an issue
("start here, then SHR-123"), a question, or a pasted review. Read this file
and Linear's "Start here" document, then:

- an issue named: work on it (Every task, below);
- a pasted review: follow "Reviews and work from other tools", below (an
  issue of its own if it covers the whole project);
- a question or a discussion: answer it; record what it decides (wrap-up);
- nothing more: say in a few lines what is open and in progress, and ask
  what to do.

**One task per session.** Every turn re-reads the whole conversation, so a
long session makes each later task cost more. Start a new session for each
pull request when you can.

**Spend tokens on the work, not around it:**

- Long command output (tests, logs, builds, diffs) goes to a file outside
  the repository (a temporary or scratch folder); read its end or search
  it. Never shorten a failing test's output before you have read it.
- In chat, answer first. Don't restate the question or recap what you did;
  the closing note on what was skipped or not checked, and the wrap-up
  list, still go in. Write plain, full sentences the owner can follow.
- Show code in chat as the changed lines with a little context, not whole
  files.
- No commentary between routine steps: one line before a long run, one
  with its result. Say anything unexpected when it happens: a failure, a
  skip, a warning, a retry or a change of plan.

**Wrap-up.** When the owner says "wrap up", or before a session ends, go
back through the conversation and record what is not yet written down:
each decision (`docs/decisions.md` in a pull request, or on its issue),
each new idea or "later" (a Backlog issue), each open question (on its
issue, or listed for the owner). Update the "Where it stands" line of any
unfinished issue, and "Start here" if the open work changed: replace its
Open work section, never append to it. What a session did goes on its
issue. Then tell the owner, in a few lines, what you recorded and where, so
they can check nothing is missing.

## Every task

1. **Read before acting.** As soon as there is a task, read the session
   record and post its usage on the issue as the task's start figures, so
   they outlive the conversation (Claude Code on the web: `get_session`;
   elsewhere, only figures a tool returned to you). Then read the area of
   `docs/features.md` you will touch, the matching sections of
   `docs/decisions.md` and the Linear issue. Check `git status` and that
   your branch is up to date with `main`.
2. **Find the issue, don't make a duplicate.** Search Linear's open and
   archived issues for the subject before creating one. If one exists, work
   in it. If the work is new, create one with the template below.
3. **Agree non-trivial work first.** A new feature or a change of behaviour
   gets a short design (`docs/superpowers/specs/`) the owner approves
   before code. A fix whose whole change fits in a message is shown and
   agreed in the conversation.
4. **Build test-first** where there is behaviour to test.
5. **Update the docs in the same pull request**: `docs/features.md` for
   what changed on screen or in the bot, and a section in
   `docs/decisions.md` for every product decision.
6. **Open the pull request** with the template, referring to the issue as
   `Refs SHR-123`. Never `Fixes`, `Closes` or `Resolves`: a merge must not
   close an issue before the change is live.
7. **Before any merge or migration, run the `reviewer` agent** on the
   pull request, even when the owner asked for the merge first. Post its
   review on the issue, signed as the reviewer agent, and answer each
   finding by number (see "Reviews and work from other tools"). If the
   fixes change code, run it again on the final version; wording-only fixes
   need no second review. **Merge only when the owner says so** (squash).
   Migrations go to production only on "apply and merge" (below).
8. **After the merge, check it is live**: CI green on `main`, the release
   check passed, the migration applied, the site serving the new build. Then
   comment on the issue with what shipped and move it to Done, or say
   what is left and leave it open.

Never claim something works without having run it. Say what was not checked.

## Linear

**Statuses.** Backlog: wanted, not scheduled. Todo: next. In Progress: a
branch exists. In Review: a pull request is open. Done: live and checked.
Canceled or Duplicate: not doing, with a comment saying why or where.

**Labels.** One type: Feature, Improvement or Bug. One source: Source:
Owner, Source: Claude or Source: Review (from another tool or person).

**An issue** is one piece of work a pull request or an owner step can finish.
A feature that needs several pull requests gets a parent issue with one
sub-issue per pull request, no deeper. Template:

```markdown
**Why:** the problem, in the household's terms.
**Done when:** checks a reviewer can verify.
**Not in scope:** what this deliberately leaves out.

>>> Agent notes
Files, functions, plans, links. Optional.
>>>
```

**Where it stands** goes in the description's first line once work has
started (`**Where it stands (15 Dec):** …`), replaced, not appended, as it
moves.

**A progress comment** is one event, in a few lines. The comment that
closes a task adds a Run line:

```markdown
**Merged and live:** shreydxb/rokda#123, migration `20261215…` applied.
Checked: release check green, the screen shows the new column.
Left: nothing. / Left: the bot side, in SHR-456.
Run: claude-opus-5-6, effort medium · this task +12,400 output,
+3,100,000 cache-read tokens, +2.10 USD (API-equivalent, as reported) ·
sub-agents, for reference: reviewer (opus) 30,505 tokens.

— Claude Code · 15 Dec 2026 · <session link>
```

**The Run line is copied, never estimated.** The model, effort, output
tokens, cache-read tokens and cost come from the session record (Claude
Code on the web: `get_session`, its `session_context.model`,
`effort_level` and `usage`). The task's figures are its end figures less
the start figures posted on the issue. A task over several sessions lists
each session's end less start, with its link; a session whose start was
not posted is "not reported". In Claude Code on the web the record
counts only finished turns: a session's first turn reads zero (post that
as its start figures), and a reading taken during a turn leaves that turn
out. Read the end figures in a later turn; if the session has ended, read
them with `get_session` on its id and post them on the issue. The cost is what the tool reports, an
API-price equivalent, not a charge. A sub-agent's figure is the total the
tool reported when it finished, and its model the one named when it
started; it is listed for reference and never added to the task's
figures, which may already include it. A figure no tool returned to you
is written "not reported". If the model or effort changed during the
task, or the model that answered (`last_served_model`) differs from the
one chosen, give both.
The session link is the evidence: the transcript behind it shows what
really ran.

**Sign every text an agent writes in Linear** (descriptions, comments,
documents) with a last line naming the tool and the date, and the session
link where there is one: `— Claude Code · 15 Dec 2026 · <link>`,
`— Codex · 15 Dec 2026`, `— ChatGPT review, pasted by owner · 15 Dec 2026`.
Linear shows every agent as the owner's account; the sign-off is the only
record of who wrote it. Unsigned text is the owner's.

**Owner steps** (dashboards, accounts, household data) are issues like any
other, written as a checklist the owner can tick.

**Documents** are for what has no better home: "Start here", private
runbooks, and reviews attached to their issue. No handover documents: the
issues and "Start here" are the handover.

## Reviews and work from other tools

A review may come from any tool or person: the `reviewer` agent, ChatGPT,
Codex, a separate Claude chat with or without the repository, or someone
reading the code. The review before a merge is still the `reviewer`
agent's (Every task, step 7). Attach the review to its issue: as a
comment, or as a document on the issue when it is long. It starts with
what was reviewed (the pull request or commit) and uses this form:

```markdown
**Review of** shreydxb/rokda#123 at `abc1234`, by <tool or person>.
**Verdict:** pass / changes needed / blocked.

1. **<Finding>** (important / minor). Where: `file:line`. Expected: … Actual: …
   Fix when: …

**Not checked:** …

— <tool> · <date> (pasted by owner, if so)
```

A review of the whole project, or of many areas at once, gets its own
issue ("Review by <tool>, <date>"), with the review attached as a document.
Each finding the implementing agent agrees with becomes work: added to an
existing issue, or a new one linked to the review's issue. A finding it
disagrees with is answered with its reasons, for the owner to decide.

The implementing agent answers each finding in a reply, by number: fixed
(with the commit), not fixed and why, or moved to a new issue. A tool with
no access to Linear or GitHub gets this file, the issue text and the diff
from the owner, and returns its review in this form for the owner to paste.

## Code

- Plain JavaScript and JSX, single quotes, long lines, no Prettier.
- **Before writing code, in this order:** does it need to exist (name what
  you skip, in one line)? Does the codebase already have it? The platform or
  standard library? An installed package? Only then write the least code
  that does the whole job: every caller, test, fixture and doc it touches.
- **No code "for later":** no abstraction, option or wrapper the task does
  not need. Deleting beats adding. Keep the file's existing structure.
- **Fixing a bug:** find every caller of what you change first, and fix the
  cause once, where it lives.
- **Code that moves keeps its validation and error handling.** Never cut
  validation, error handling, security or accessibility to make code
  shorter.
- **Comments say why, in a line or two;** the code says what.
- **Tests:** money, dates, the database, the bot and anything with a branch
  get a test first. Copy, styling and docs-only changes need none.
- Pure logic goes in `src/lib/*.js` with a `*.test.js` beside it. Screens in
  `src/screens/**` get a `*.test.jsx` for behaviour that matters.
- Anything the bot shares with the app lives in both `src/lib/` and
  `supabase/functions/_shared/applib/`. The bot's copy may be trimmed to
  what it uses; each declaration both files have is identical
  (`scripts/applib-parity.test.mjs`).
- `design/prototype/` is the authority on look (graphite and iris, Geist;
  `design/README.md`).
- Desktop first: new work is built and checked on desktop. Keep existing
  phone layouts working where a change touches them; Playwright runs the
  desktop project (`PLAYWRIGHT_PHONE=1` adds the phone one).

## Models and agents

Use the cheapest model that does a job well, and decide it yourself; the
owner should not have to choose. The session runs on the model and effort
the owner picked.

**What to hand off.** Hand a job to a sub-agent when it is self-contained
and needs no conversation with the owner: a wide search of the code or the
web, a planned task, the review before a merge. Design, decisions and
anything you must discuss with the owner stay in the session, whatever its
model. Start a sub-agent without asking when this section, a step in
"Every task" or a superpowers skill calls for one.

**Which model, in Claude Code.** Name the model each time you start one:

| Job handed off | Model |
|---|---|
| Searching the code, reading web pages or docs | Haiku 5.5 |
| A planned task, tests, routine fixes | Sonnet 5.6 |
| Debugging something odd, the review before a merge | Opus 5.6 |

Start one by its short name (`haiku`, `sonnet`, `opus`), which Claude Code
points at the newest version. If a sub-agent reports an older version than
the table's, tell the owner.

Leave effort at its default. Two reviewers live in `.claude/agents/`, with
their model in the file; another tool can be given a file as its
instructions:

- `reviewer` (Opus): a fresh, independent review of a pull request before
  merge, in the review form above. Use it for the review before a merge,
  in place of the superpowers code reviewer, so a change is reviewed once.
- `lean-reviewer` (Sonnet): on request or on a large pull request, "what
  here could be smaller or deleted?".

End each piece of work by saying what was skipped or not checked.

## Checks before pushing

```sh
npm run lint            # every .js and .jsx file outside design/ and .claude/, as CI runs it
npx vitest run
VITE_SUPABASE_URL=https://e2e.supabase.test VITE_SUPABASE_PUBLISHABLE_KEY=e2e-key VITE_TELEGRAM_BOT=e2e_bot npm run build
npx playwright test     # CHROMIUM_PATH=<chrome> where Playwright's own browser is missing
node scripts/check-private.mjs --base origin/main
```

Bot changes, from `supabase/functions`. Without Deno (a cloud session, where
its own installer is blocked), install it from npm first. `--no-lock` keeps
these runs from rewriting the root `deno.lock`.

```sh
npm install -g deno@2   # only where `deno` is missing
deno check --no-lock --node-modules-dir=none telegram-webhook/index.ts
deno test --no-lock --node-modules-dir=none --allow-env --allow-read --allow-net=api.telegram.org,openrouter.ai,supabase.test telegram-webhook/ _shared/requestAuth.test.ts _shared/scheduledCallers.test.ts _shared/quoteTime.test.ts _shared/redactSecrets.test.ts dividend-refresh/sources.test.ts sms-capture/index.test.ts
```

Database changes need a local Postgres. Set it up once, as
`scripts/ci-postgres.sh` does in CI: start it, copy in the pg_cron/pg_net
stubs and set the `postgres` password.

```sh
pg_ctlcluster 16 main start
cp supabase/test/fake-extensions/* /usr/share/postgresql/16/extension/
su postgres -c "psql -c \"alter user postgres password 'postgres'\""
export PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres
```

Then, one at a time: each build changes roles the whole server shares, and
two at once can fail with "tuple concurrently updated".

```sh
bash scripts/verify-migrations.sh
bash scripts/verify-concurrency.sh
# then, for each of rokda_behaviour and rokda_rls: create the database, load
# supabase/test/platform-shim.sql and every migration in order, and run
# supabase/test/migration-behaviour.test.sql / rls-policies.test.sql
```

New tables need RLS policies and a case in `rls-policies.test.sql`; new
constraints and triggers need a case in `migration-behaviour.test.sql`.

## Production

Production is the Supabase project in `docs/environments.md`. Treat it as
read-only unless the owner asks for a change; never send real Telegram
messages. CI on `main` checks that production's migrations and Edge
Functions match the commit.

1. Write `supabase/migrations/<timestamp>_<name>.sql` and its tests; open the
   pull request.
2. Only on "apply and merge": apply the file's contents to production under
   the same name (Supabase `apply_migration`).
3. Read the version production assigned
   (`select version, name from supabase_migrations.schema_migrations order by version desc limit 1`),
   `git mv` the file to that version, and add its entry to
   `docs/applied-migrations.json` with `fingerprint`, `framingFingerprint`
   (from `scripts/compare-migrations.mjs`) and `fingerprintVersion: 2`.
4. `npm run compare:migrations -- --strict` must pass. Push: the pull
   request's "migrations applied to production" check, red until now, turns
   green. Wait for all of CI to be green, then merge (squash).
5. Edge Functions deploy from `main` through the Supabase GitHub
   integration; Cloudflare Pages builds `main` on every push. The release
   check ("production matches main") proves the database, the functions and
   Cloudflare's deploy of the commit; read its result.

## Git

- Work on the branch the session names. GitHub deletes a pull request's
  branch when it merges; after a merge, reset the local branch to
  `origin/main`, and the next push recreates it.
- CI runs on pull requests and on pushes to `main`, not on branch pushes.
- Commit messages: a short subject, then what changed and why.
