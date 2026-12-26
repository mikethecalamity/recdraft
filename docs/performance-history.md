# Live draft performance: test history

What past tests showed, what was fixed, and what is still open. The rules that came out of it are in
[PERFORMANCE.md](../PERFORMANCE.md).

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

## Server CPU on Vercel (Dec 2026)

RecDraft and RecGames share one Vercel account, which passed the free plan's 4 hours of Active CPU on Dec 25. From
Vercel's own numbers for Dec 10-26 (functions + proxy; they add up to 2.4 of the 4.1 hours billed, the rest is unexplained):

- **RecDraft 1.93 h, RecGames 0.48 h.** About 95% of RecDraft's was Dec 12-20, the big draft tests, mostly before the
  board was made lighter. A full test draft day cost 0.50 h on Dec 16 and 0.18 h on Dec 20. A quiet day costs about 44 s.
- **Footer links loaded ahead: about a third of RecDraft's total.** Over 99% of the requests for About, FAQ and Terms were
  the browser loading them ahead, not visits. Changed: on a local build, opening a page
  went from 15 loads ahead to 2.
- **One bot asking for `/wp-admin/install.php`: about 40% of a quiet day**, since each try built a board page (~230 ms) to
  say "not found". Changed: the proxy answers 404 for `.php`.
- **Already fine:** `/api/version` always comes from Vercel's cache. There are no database timers.
- **Tried and dropped:** skipping the proxy's session check for signed-out visitors (2.25 to 2.00 ms, within the noise).
- **Roster image (Dec 26):** it was drawn again on every request (about 3.3 s of CPU each on Vercel), and leagues can embed it
  on their own sites. Now it's drawn once and kept for up to 30 days, or until something on it changes. On a local build, repeat requests took
  about 10 ms or less.
- **Drawing the roster image (Dec 26):** 12.5 s of CPU down to 0.42 s (average of 3 runs each, 12 teams of 12, same picture). That's
  on a test machine about 4 times slower than Vercel, where the old drawing took about 3.3 s. Every team card was clipped
  (`overflow: hidden`), which put a full-page mask on each line of text. Now only cards with text that might not fit are clipped.
- **No 10x on the live board (Dec 26).** Tested on a local production build with a made-up 12 × 12 draft:
  - A reload takes about 24 ms of CPU for a visitor and 32 ms for a captain. Next.js alone takes about 15 ms for any page.
  - After a pick, each screen makes 3 requests and runs about 90 ms of script on a phone-speed processor, using 7-9 MB of memory.
  - Players' past seasons are two thirds of the data in a reload (before compression). Leaving them out would save only 4-11% of the CPU.
- **Pages loaded ahead no longer wake the proxy (Dec 26).** Each one cost about 10 ms of CPU on Vercel to check a session nothing on
  it reads. Opening the page for real still refreshes the session.
- **Reads past 1,000 rows (Dec 26).** The database returns at most 1,000 rows per read and doesn't say when it leaves some out. Draft
  history, the site admin's player count and the week's activity could pass that; they now read every page (`src/lib/all-rows.ts`).
- **There was a 10x, in the database (Dec 26, found in RecGames first).** It doesn't show in CPU numbers, because the site is only waiting.
  The privacy rules called `sql` helper functions, which Postgres planned again for every row: a visitor counting the live draft
  history took 31.8 ms, against 0.17 ms without the rules. Now they're `plpgsql`, and the big tables ask once per query (migration
  `20261226120000_fast_rules`). On a local copy: draft history 209 to 0.2 ms, a season's roster 30 to 0.1 ms, a league's players 36 to
  0.1 ms. 14,880 answers (10 kinds of people, 16 mixes of private and public, every table) were the same before and after.

Still to do: compare Vercel's numbers again a few days after these changes go live.
