# RecDraft: live draft performance

What we learned getting live drafts to hold up, how the board stays fresh now, and the rules to keep
so it stays that way. Read this before changing anything on the draft board, picks, or what the board loads.

## What happened

| | Dec 15 (before fixes) | Dec 16 test (after the first round of fixes) |
|---|---|---|
| Draft | 12 captains, 1 admin, 1 public board | Same, full 12 × 10 draft, 68 minutes |
| Peak database requests / minute | about 4,100 | 2,629 (average about 1,000) |
| Failed requests | up to 93%; the database stopped answering and needed a restart | 0 of 69,825 |
| Time to save a pick | 1.5–1.8s | 1.2s (faster since: the pick answers before the board is rebuilt) |
| Pick reaching other screens | not measured | about 3.5s (faster since: shorter reload delays) |

**Why it fell over:** every open screen checked for changes every 3 seconds (3 queries each), rebuilt the
whole board (about 25 queries) on every pick at the same instant, listened to 7 table feeds (Supabase checked
permissions for each screen on each change, and undos from every draft reached every board), and asked
Supabase's sign-in service who was looking on every request. Database size was never the problem (18 MB).

## How a live board stays fresh now

- **Push, don't poll.** A database trigger (`board_changed`, migration `20261216100000_board_broadcast`)
  sends one short "changed" message per change to topic `board:<season id>` (picks, teams, seasons, mock
  drafts, trades). Screens check every 20s only as a safety net.
- **Shared version check.** On a message, each screen asks `/api/board-version?season=…&at=<change>`. Every
  screen asks the same address, so Vercel's cache answers once per change. The safety-net check uses a
  10-second bucket (`b=`) the same way.
- **Reload only when behind**, compared with the board's fingerprint (`src/lib/board-fingerprint.ts`).
  Signed-out screens reload straight away (they share a cached board); captains and admins wait a random
  0–0.6s so they don't all hit the server at once.
- **One board per way of seeing it** (`src/lib/board-data.ts`). `buildShared` builds the board once per
  pick for each *look* (read as a visitor or as an admin; full or short last names) and caches it on
  Vercel (`"use cache: remote"`, keyed by the draft's fingerprint). `personalize` adds each person's
  private extras on top: a captain's queue and what they can pick, team contacts, trades, admin tools,
  contact info after lock.
- **Sign-ins checked locally.** The proxy and hot paths use `getClaims` / `getSignedIn` (the session
  token is verified on Vercel), not `getUser` (a call to Supabase every time).
- **Picks answer first.** `makePick` saves and replies without rebuilding the board; the screen shows the
  pick as saved at once and loads the new board in the background. Each pick logs `[pick] Nms (load, save,
  after)` to Vercel's logs. A pick also carries the pick number the screen showed, so a late tap can't land
  on the next team.
- **Fail fast.** Supabase calls give up after 10s (`src/lib/supabase/timed-fetch.ts`) instead of holding a
  request open for 5 minutes.
- **Less logging work.** Board views are remembered in memory before asking the database (once per visitor
  per 30 minutes); views from scripts (no browser) aren't logged.
- **Phone-side guesses stay on the phone.** Likely-pick lines, queue notes and Auto draft run a simulation
  in the browser (`src/lib/draft/rank-sim.ts`, about 10ms for 12 teams × 11 rounds), once per board version.

## Rules for new code

1. **No new polling.** If a change should show on boards, make sure its table is in the `board_changed`
   trigger. If it must show instantly, make sure it changes the board's fingerprint; otherwise the shared
   board picks it up within about 20 seconds.
2. **Shared vs private.** Anything everyone with the same look sees goes in `buildShared`. Anything about the
   person looking (their team, contacts, trades, admin-only data) goes in `personalize`, never in the shared
   copy. Code inside a cached function can't read cookies or headers.
3. **Keep hot paths lean.** Picks, the version check and board loads: run lookups in parallel, no
   `refresh()` in pick actions, no `getUser`.
4. **Count the cost per pick.** Multiply any new per-screen lookup by the number of screens (14+ in a normal
   draft) before adding it.
5. **Don't push during a live draft or demo.**
6. **Test big changes with a load test** before a real draft, ideally on a separate Supabase project.

## Still open

- **Short stalls (Dec 16 test: 12:12, 12:42, 1:01 AM).** Picks took 9–15s. Supabase was nearly idle for the
  ~10s before each one, so the wait was on Vercel's side before the pick reached the database (a server
  starting up, or one busy building boards). Next test: compare the `[pick]` timings with Vercel's request
  times to confirm.
- **Real numbers for the shared board for captains and admins** (Dec 16, 4 AM). Estimated at about a quarter
  of the earlier ~540 requests per pick; measure in the next test.

## How to check a draft

- **Vercel:** runtime errors, and logs filtered to `[pick]` for pick timings.
- **Supabase logs:** `edge_logs` counts per 5 seconds show each pick's burst of requests; `postgres_logs`
  for errors. `pg_stat_statements` shows the slowest queries.
- **If boards hang:** check Supabase's project status first. A restart (Project Settings → General →
  Restart, not Pause) clears a stuck data service without losing data.
