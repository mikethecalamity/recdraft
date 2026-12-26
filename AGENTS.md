# RecDraft

Live draft boards for rec leagues (Next.js 16, Supabase, Vercel), live at recdraft.app.

## Where to look

| For | Read |
|---|---|
| What the app does, by topic | [SPEC.md](SPEC.md) |
| Anything on the draft board, picks, or what the board loads | [PERFORMANCE.md](PERFORMANCE.md) first |
| Open work, finished work | [TODO.md](TODO.md), [docs/done.md](docs/done.md) |
| Setup and hosting | [README.md](README.md) |

These folders have rules of their own in a `CLAUDE.md`. Read it before changing anything in them (Claude Code loads it
by itself): `supabase/`, `src/lib/draft/`, `src/app/[league]/[season]/`.

If `codegraph` is installed (`.codegraph/` is there), use it before changing shared code: `codegraph impact <name>` shows what a
change reaches, `codegraph affected <file>` which tests to run. It updates itself at the end of every turn
(`.claude/settings.json`); after changing code in the same turn, run `codegraph sync -q` first. It doesn't know the SQL in
`supabase/`, and for "how does this work" plain search finds more.

## Checks

Run all of these before calling work done:

```
npx prettier --print-width 140 --write <changed .ts/.tsx files>
npm run -s typecheck
npm run -s lint
npx vitest run
```

## Rules

- **Pushing to `main` deploys the site and applies new migrations.** Never push there during a live draft or demo.
- **Merge straight to `main`, without a pull request** (Mike, Dec 26). Ask Mike before each merge, once the checks and the
  branch's preview build pass and no draft is live.
- **Check permissions on the server** in every server action and route: who is signed in, and whether they may touch
  this record. Check input there too (type, length, range, and that ids belong to the league).
- **Contact info is never public.** Admins see it all; captains only after lock, and only what the league's settings
  allow (see [Players](docs/spec/leagues-and-players.md#players)). Don't send it to the browser for anyone else, not
  even in props.
- **Captain links (`/c/<token>`) stay captain-only** and never sign anyone in as an admin.
- **The Supabase secret key stays server-only.**
- **Saves that can race** (two people at once, retries, double taps) check the current state in the same transaction
  or a conditional update.
- **A read returns at most 1,000 rows,** without an error. Use `allRows` (`src/lib/all-rows.ts`) for anything a league can grow past that.
- **Reuse `src/components/` and the helpers in `src/lib/`** before adding new ones. No new dependencies unless asked.
- **Components stay on the server** unless they need state, effects or browser APIs.
- **Icons are outlines** from `src/components/icon.tsx`, never emoji (Mike, Dec 26). It's the same file in RecGames: change both. Labels are
  in sentence case, not capitals, except small badges (INACTIVE, FINAL).
- **Accessibility:** real buttons and labels, keyboard access, visible focus, alt text.
- **A failing test may be a real bug.** Don't weaken it to get it passing.
- **No load tests against recdraft.app** unless Mike asks, and never during a live draft.
- **Made-up names only** in tests, examples and docs.

## Keeping these docs right

- When a decision or behavior changes, update its file in the same commit as the code.
- Write each rule in one place and link to it.
- If the same mistake happens twice, add a test or lint check for it, or else a rule where it would have been seen.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
