# RecDraft: live draft performance

What we learned getting live drafts to hold up, how the board stays fresh now, and the rules to keep
so it stays that way. Read this before changing anything on the draft board, picks, or what the board loads.

Test results, past fixes and open problems are in [docs/performance-history.md](docs/performance-history.md).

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

**Which matters more** (Mike, Dec 26): while a draft is live, speed beats saving CPU. The rest of the time, saving CPU
beats speed.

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
7. **Clean up.** Every subscription, listener, interval and timeout is cleared on unmount; none are added on each
   render or reconnect.
8. **Retry gently.** Back off with a random delay and a cap, never in a tight loop, and catch up on state after
   reconnecting. A dropped connection shows a stale or offline state, not an error loop.
9. **Throttle bursts** (typing, dragging, scrolling) before they reach the network or redraw the board.
10. **Background work costs money with nobody there.** Vercel bills the time its servers run code, so timers, polling and
    links loaded ahead all count (pages loaded ahead skip the proxy, but still cost). Keep `prefetch={false}` on links that
    sit on every page (the footer): a live board loads its visible links ahead again on every refresh. What used the time:
    [docs/performance-history.md](docs/performance-history.md#server-cpu-on-vercel-dec-2026).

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
