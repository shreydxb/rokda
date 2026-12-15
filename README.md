# Rokda

A private household finance app — net worth, cash flow, budgets, investments, and planning in one place. Built with Vite + React + Supabase.

Its look follows the clickable prototype in `design/prototype/` (the revamp, November 2026). Independent from any prior project; started from scratch.

## Stack

- Vite + React
- Supabase (Postgres, Auth, RLS)
- react-router-dom
- Vitest + Testing Library

## Development

```bash
npm install
cp .env.example .env   # fill in your Supabase project values
npm run dev
```

`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are required for a
production build as well as for `dev`. They are inlined at build time, so
without them `src/lib/supabaseClient.js`'s top-level throw folds to a constant,
the bundler eliminates every statement after it, and `npm run build` reports
success while emitting a vendor-only chunk that renders nothing.

## Checks

```bash
npm run lint               # application source only; design/ is generated and excluded
npm test                   # vitest, including the QA regression suite
npm run build
npm run verify:build       # asserts the bundle actually contains the application
npm run compare:migrations # repository migrations vs what is applied
npm run verify:migrations  # build a throwaway database from the migrations (needs a PostgreSQL)
```

CI (`.github/workflows/ci.yml`) runs a locked install, lint, tests and build for
every pull request and every push to `main`.

`design/` holds the design reference: the prototype and the archived earlier
mock. It is reference material: it is excluded from lint and is not edited to
satisfy a rule.

## Build identity

Every build knows its own commit. `vite.config.js` injects `__BUILD_SHA__` from
`VITE_COMMIT_SHA`, Cloudflare's `CF_PAGES_COMMIT_SHA`, CI's `GITHUB_SHA`, or local `git rev-parse HEAD`,
and the foot of Settings → Household shows it (`build abc1234`, with the full commit
and build time on hover), so anyone checking the live site can name the commit it
was built from.

## How work is organised

`AGENTS.md` is the one set of rules for anyone, person or AI agent, working
here: where each fact lives, what never goes into this public repository, and
how work moves from an issue to production. In short:

- `docs/features.md` says what the app does; `docs/decisions.md` says why.
- Open work, the owner's own steps and anything private are tracked in Linear,
  project "Rokda".
- A change is done when it is merged, applied and checked live, not when CI
  is green.
