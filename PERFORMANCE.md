# RecDraft: live draft performance

What we learned getting live drafts to hold up, how the board stays fresh now, and the rules to keep
so it stays that way. Read this before changing anything on the draft board, picks, or what the board loads.

## What happened

|                                 | Dec 15 (before fixes)                                          | Dec 16 test (after the first round of fixes)                      |
| ------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------- |
| Draft                           | 12 captains, 1 admin, 1 public board                           | Same, full 12 × 10 draft, 68 minutes                              |
| Peak database requests / minute | about 4,100                                                    | 2,629 (average about 1,000)                                       |
| Failed requests                 | up to 93%; the database stopped answering and needed a restart | 0 of 69,825                                                       |
| Time to save a pick             | 1.5–1.8s                                                       | 1.2s (faster since: the pick answers before the board is rebuilt) |
| Pick reaching other screens     | not measured                                                   | about 3.5s (faster since: shorter reload delays)                  |

**Why it fell over:** every open screen checked for changes every 3 seconds (3 queries each), rebuilt the
whole board (about 25 queries) on every pick at the same instant, listened to 7 table feeds (Supabase checked
permissions for each screen on each change, and undos from every draft reached every board), and asked
Supabase's sign-in service who was looking on every request. Database size was never the problem (18 MB).

**Dec 20 test** (same Free plan Nano, after the Dec 20 changes): 12 × 12 draft, 12 captains, 1 admin, 1 public
board and 20 viewers coming and going (about 34 screens), captains and viewers busy with queues between picks;
72 minutes, 130 picks.

- Pick save: median 0.47s, p95 1.55s in the browser; on the server (`[pick]`) median 0.3s, p95 2.3s.
- Pick reaching other screens: median 2.8s, p95 12.4s (the test machine itself was overloaded, so partly its lag).
- About 400 Supabase requests per pick including all the browsing (Dec 16: 700–800), 0 failed, 0 5xx. The
  database was busy about 3% of the time (`pg_stat_statements`: 112,514 statements, 136s in total).
- One draft-wide freeze in 72 minutes (pick #51, screens 17s late) vs six in 41 minutes on Dec 16, and a few
  shorter slow moments. They hit when traffic was low too, so they're Nano pausing, not load: bursts of
  150–389 requests in 5 seconds were normally answered in ~76ms.
- The board check refused nothing (0 "The board changed"); undo, package deals and captain links all worked.
- Broke: **12 captain links opened at the same moment** froze the database for ~20s (see Still open).

## How a live board stays fresh now

- **Push, don't poll.** A database trigger (`board_changed`, migration `20261216100000_board_broadcast`)
  sends one short "changed" message per save (once per season per transaction, migration `20261220120000_one_board_message_per_save`) to topic `board:<season id>` (picks, teams, seasons, mock
  drafts, trades). While drafting, screens check every 20s only as a safety net (skipped for 12s after a message, an announced check or a reload, since its 10s answer can still be the old one). Idle boards use a 5-minute safety net, or 60s for non-admins on a private season (`data.poll`); hidden tabs never refresh.
- **Shared version check.** On a message, each screen asks `/api/board-version?season=…&at=<change>`. Every
  screen asks the same address, so Vercel's cache answers once per change. The safety-net check uses a
  10-second bucket (`b=`) the same way.
- **Reload only when behind**, compared with the board's fingerprint (`src/lib/board-fingerprint.ts`).
  Signed-out screens share a cached board and check after a random 0.3–2s (so the first request warms
  the cache for the rest); captains and admins check after 0.15–0.75s and wait a random extra 0–0.6s to reload (signed-out screens spread their reloads over 1.7s).
- **One board per way of seeing it** (`src/lib/board-data.ts`). `buildShared` builds the board once per
  pick for each _look_ (read as a visitor or as an admin; full or short last names) and caches it on
  Vercel (`"use cache: remote"`, keyed by the draft's fingerprint). `personalize` adds each person's
  private extras on top: a captain's queue and what they can pick, team contacts, trades, admin tools,
  contact info after lock.
- **Sign-ins checked locally.** The proxy and hot paths use `getClaims` / `getSignedIn` (the session
  token is verified on Vercel), not `getUser` (a call to Supabase every time). In the browser, the theme switcher
  and the captain guide read the session the browser already has (`getSession`), so a page load doesn't call
  Supabase's sign-in service (only when the session's token is about to expire).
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

- **Database freezes (Dec 16 tests).** In the 12:00–1:08 AM test, picks took 9–15s with Supabase nearly idle
  beforehand. In the 4:33–5:57 AM test (12 captains, 20–21 viewers) there were about 10 freezes of 10–30s (two
  came and went for ~2 minutes); simple lookups went from ~30ms to 4–8s, and the worst pick logged
  `[pick] 17859ms (load 7178, save 6617, after 4064)`, so the database itself was slow. No Postgres errors,
  some starting at low traffic. Supabase's charts (Reports → Database) showed why: the project is on the Free plan's
  Nano size (about 0.5 GB of memory, slowest disk), memory commitment was flagged severe, swap reached 500–700 MB
  during tests and IOWait jumped to 15–30%: the database overflowed to a slow disk and stalled.
  **Dec 20:** still on Nano (406 MB of RAM). It runs from swap even when idle (378 MB of swap, memory commitment
  "warning"); during the test swap sat at 400–415 MB with a spike to 491 MB at 13:12 UTC, matching a 4.1s pick save,
  and commitment was "severe" (1.2 of 1.47 GB). The code is no longer the main load (database ~3% busy), so the next
  step up is the machine: Pro (Micro, 1 GB), only once real drafts show freezes like these. Change sizes only when
  no draft is running (a few minutes offline).
- **Requests per pick:** about 800 in the 4:33 AM test; about 400 on Dec 20 with more screens (34) and busy queues.
- **Captains joining at the same moment (Dec 20).** 12 captain links opened together: each link makes two calls to
  Supabase's sign-in service (a login link, then signing in; up to 2s and 3–3.6s each with 12 at once), and each
  captain's board then asked the sign-in service "who am I?" twice from the browser (theme and captain guide, ~6s
  each). The sign-in service writes to the same small database, which stalled for ~20s (requests that normally take
  0.15s took 9–16s). Fixed after the test: the board makes no sign-in calls any more (it reads the browser's own
  session). **Retest (17:04 and 17:06 UTC, 12 signed-out captains at once, twice):** every captain on their board in
  2.8–6.0s (none within 22s before), the sign-in steps took at most 0.19s and 0.15s, the burst's 249 requests in
  5s were answered in a median 58ms, and no browser asked "who am I?". The two sign-in calls per link remain and
  are fine now. A 20-second Nano pause followed with almost no traffic (17:04:40–17:05:05, up to 6.5s), the same
  machine pauses as above.
- **Viewer lookups on every reload (fixed Dec 20).** Each signed-in screen worked out who's looking again on every
  reload (`site_admins`, `league_admins`, `player_contacts`: about 40 of the requests per pick). Board loads now
  reuse those answers for 30s per server (`getViewer(…, { cached: true })`; actions still check fresh). Retest: about
  220–255 requests per 20-second pick window with 23 screens.
- **Fixed after the 4:33 AM test:** a slow database answer to the version check was cached for every screen
  (screens sat ~20s behind); now it's never cached, screens retry in 2–3s (backing off 5s, 10s, 20s, then 30s while it keeps failing), and there's a follow-up check
  2.5s after each change. Offline screens no longer reload into the browser's offline page.

- **Lighter database (Dec 16, migration `20261216140000_lighter_database`).** Tables no longer streamed into Realtime
  (nothing listens since boards switched to the "changed" message); admin rules cover writes only, so reads run one
  rule instead of two on every row; indexes on the columns boards join on; the activity log's read rule works out
  the signed-in user once per query.

- **One change per pick (Dec 16, migration `20261216150000_record_picks`).** The 2:43 PM test showed screens
  reloading twice per pick: the pick and the clock reset were separate saves, so they announced two changes.
  Now `record_picks` saves the pick, any partners or only-valid-choice picks, and the clock or status change in one
  transaction, and the trigger stamps changes with the transaction's time, so screens hear one change. Each
  screen's board load also reads the season, its picks and teams in one request (was three).
- **Captain links:** returning captains skip the account-creation call (it ran on every link, up to 3.5s when
  the database was slow), lookups run side by side, the visit is logged after the answer, and the "already
  signed in?" check uses the session token instead of a call to Supabase.

## How to check a draft

- **Vercel:** runtime errors, and logs filtered to `[pick]` for pick timings; `[pick]`, `[undo]` and `[deal]`
  `refused:` lines say why a save was turned down (board changed, already taken, the screen was behind).
  Hobby keeps only an hour of logs: export them right after a test.
- **Supabase logs:** `edge_logs` counts per 5 seconds show each pick's burst of requests; their middle
  `response.origin_time` tells load from a stalled machine (slow when few requests came in = the machine).
  `auth_logs` show sign-in calls and how long each took. `postgres_logs` for errors ("The board changed" is a
  refused save) and checkpoints. `pg_stat_statements` shows the slowest queries; note its totals before a test and
  subtract after, to get what the test cost.
- **Memory:** Observability → Database: swap, RAM used and memory commitment (2-minute points, so short freezes
  can fall between them).
- **If boards hang:** check Supabase's project status first. A restart (Project Settings → General →
  Restart, not Pause) clears a stuck data service without losing data.
