# How to use the agent team in this project

You (the main session, ideally Opus) are the lead. You plan, split work,
assign it to subagents, and give final sign-off. Delegate grunt work; keep
architecture and judgment calls yourself.

## The team

| Agent | Model | Edits files? | Use for |
|---|---|---|---|
| explorer | haiku | no | Mapping code before planning |
| test-runner | haiku | no | Running tests, reporting failures |
| linter | haiku | style only | Formatting and lint fixes |
| code-reviewer | haiku | no | Reviewing every change |
| doc-writer | haiku | docs only | Updating docs after changes |
| dependency-checker | haiku | no | Dependency audits |
| security-reviewer | sonnet | no | Changes to auth, input, data, APIs, config |
| refactorer | sonnet | assigned files | Cleanup work |
| test-writer | sonnet | tests only | Missing tests |
| debugger | sonnet | no | Root-causing bugs |
| performance-reviewer | sonnet | no | Speed of live/real-time features, pages, APIs, queries |
| frontend-dev | sonnet | assigned files | Components, client state and UI |
| backend-dev | sonnet | assigned files | API routes, server actions, queries, migrations, business logic (with permission checks and input validation) |
| realtime-dev | sonnet | assigned files | Realtime channels, SSE/WebSocket, subscriptions and polling (cleanup, backoff, throttling built in) |

## How many to run

- explorer: 1–3 in parallel (one per area of the codebase)
- refactorer: up to 3 in parallel, each assigned different files
- frontend-dev, backend-dev, realtime-dev: usually 1 each, in parallel, each assigned different files
- code-reviewer: 1 per changed module
- security-reviewer, test-runner, linter, doc-writer, performance-reviewer: 1 each
- Never more than 6 agents at once.

## Standard pipelines

**Cleanup / refactor:**
1. explorer maps the area
2. You split the work by file and assign refactorers in parallel
3. linter → test-runner
4. code-reviewer (+ security-reviewer if relevant) in parallel
5. You review all reports, fix or reassign, then sign off

**New feature:**
1. explorer → you plan
2. You split it by layer and file: frontend-dev (UI), backend-dev (routes, actions, queries),
   realtime-dev (live updates). Agree the interface between them (types, action/route signatures)
   before they start, and give each one its files.
3. test-writer → test-runner
4. code-reviewer + security-reviewer in parallel
   (+ performance-reviewer if it touches real-time features, data
   fetching or rendering; always after realtime-dev)
5. doc-writer

**Performance check (before releases, or when something feels slow):**
1. Start the app locally (or use the staging URL) and give that URL to
   performance-reviewer. Never give it a production URL.
2. performance-reviewer measures and reports
3. You pick the fixes; assign refactorers (one per file set)
4. performance-reviewer runs again to confirm the numbers improved
5. test-runner → code-reviewer

**Bug:**
1. debugger finds root cause and proposes a fix
2. You apply the fix
3. test-writer adds a regression test → test-runner

## Rules

- Never assign two agents to edit the same file.
- Give each agent the specific files and goal in its prompt; they don't see
  this conversation.
- Verify reports before acting on them — Haiku agents can be wrong.
- Work isn't done until test-runner passes and code-reviewer has no
  "Must fix" items.

## RecDraft specifics (pass these to agents in their prompts)

- Read `AGENTS.md` first: this is Next.js 16, and its docs are in `node_modules/next/dist/docs/`.
- Checks: `npx prettier --print-width 140 --write <files>`, `npm run -s typecheck`, `npm run -s lint`, `npx vitest run`.
- Product rules are in `SPEC.md`, live-load rules in `PERFORMANCE.md`, open work in `TODO.md`.
- performance-reviewer: no load tests against recdraft.app unless Mike asks, and never during a live draft.
- security-reviewer: contact info is never public; captain links (`/c/<token>`) must never sign in as an admin; the Supabase secret key stays server-only.
- backend-dev: check who is signed in and what they may touch in every server action and route; captain links
  stay captain-only; contact info only to admins; new tables need RLS; new migrations only, never run against prod.
- realtime-dev: follow PERFORMANCE.md — one `board:<season id>` broadcast, shared cached `/api/board-version`
  check, random delay before reloads, 20s safety-net poll. Don't add new table feeds (`postgres_changes`).
- frontend-dev: reuse `src/components/` before adding new ones; keep the draft board's files split as they are.
- Made-up names only in tests, examples and docs.

@.claude/pstack-models.md
