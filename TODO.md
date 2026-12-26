# RecDraft to-do

Running list, ordered from "finish the app" to "run it as a business". Work top to bottom.
Finished items move to the top of [docs/done.md](docs/done.md), newest first.

Pushing to main updates everything by itself: Vercel deploys the site and Supabase's GitHub integration
applies new migrations (supabase/migrations). `git pull` is only needed to run it locally. If a migration
fails, it shows in the Supabase dashboard; `npx supabase db push --remote` is the manual fallback.

## 1. Finish the MVP

- [ ] Imported seasons: Archive/Unarchive to move one between Past and Active (stays locked as imported).
      Turning an imported season into a regular one you can unlock/redraft is a bigger job (history and
      board would be rebuilt; deals stored differently): only if really needed

## 2. First after the MVP

- [ ] Scheduled drafts (like fantasy sites): admins set a draft date and time; the board, captain links and texts
      count down to it.
- [ ] Auto-size the database around scheduled drafts (after scheduled drafts). Possible with Supabase's Management API:
      `PATCH /v1/projects/{ref}/billing/addons` (addon type `compute_instance`, variants like `ci_micro` / `ci_small`),
      `GET` the same path to read the current size; token permission `infra_add_ons_write` (a server-only secret in
      Vercel, never in the browser). Plan: a Vercel cron every ~15 min sizes up 1 hour before the first scheduled draft
      of a window and back down 3 hours after the last one ends; never sizes down while any draft is live or starts
      within 3 hours; overlapping drafts share one window. Each change is ~2 min offline and can fail and revert, so
      check the size afterward, retry, and email the site admin if it didn't take. Compute hours aren't covered by
      Supabase's spend cap. Needs the Pro plan (Free can't change size)
      Safeguard on size: never resize during a live draft (it'd take the draft offline): if it's straining mid-draft,
      email the site admin instead. When sizing down, don't drop below the smallest size recent load says it can
      handle: read memory/swap/CPU from the project's metrics endpoint (`GET /v1/projects/{ref}/analytics/endpoints/
      metrics`) over the last day or week, and if even quiet times swap or run hot on Micro, stay on Small (and say so)
      Resting floor as the business grows: the smallest size covering database size (each size has a recommended max
      DB size), steady-state memory, connections and disk I/O; recomputed weekly, only moves up on its own.
      Sizing for busy windows: profile one draft (peak memory, CPU, requests/min, connections vs. teams, rounds and
      screens), record the same for every real draft, and check how drafts add up with load tests of 1, 2, 3 and 5
      drafts at once (shared caches mean it's likely less than N × one draft). Then for each window: predicted peak =
      resting load + sum of its drafts; pick the smallest size where that stays under ~60–70% of its memory and CPU
      (e.g. five big drafts at once → Large for that window, back to the floor after)
      Disk: on Pro, Supabase grows the disk by itself at 90% full (+50%, a few times a day at most) and makes the
      database read-only at 95%; growing past 8 GB needs the Spend Cap off, and disks never shrink. Our check, in the
      same weekly job and whenever a league or season is created: disk use vs. size, and the size each compute tier
      is recommended for; at 85%, email the site admin (and grow it ahead if the API allows; verify). Estimate what
      a new league adds from current per-league numbers (a draft is a few KB; activity log is the main growth, kept
      90 days; photos and logos live in Storage, which is billed separately from the database disk)
- [ ] Live draft stalls (12-captain test, Dec 16: 12:12, 12:42, 1:01 AM): picks took 9–15s, but Supabase was nearly idle
      for those ~10s, so the wait was on Vercel's side before the pick reached the database (a server starting up, or
      one busy building boards). Next draft: compare the "[pick]" timing logs with Vercel's request times to confirm
- [ ] Next stress test: try the Dec 20 changes for real (saves now check the board first, migration
      `20261220110000_picks_check_board`; so far only checked in code and against the schema):
  1. Make a pick, then undo it: both save, and other open screens update within a few seconds
  2. Draft a player in a package deal, then place the partners: they land on the team and the draft carries on
  3. Open a captain link as that captain: it signs in. Opened by someone who is an admin (or has a pending admin
     invite) it goes to the admin login instead
  Dec 20 test: undo, package deals and captain links worked (docs/performance-history.md). Not recorded there: opening
  a captain link as an admin (step 3)
  If a pick is refused with "That pick was just made" when nothing else happened, note the time: Vercel's logs show
  `[pick] refused: ...` (board changed, already taken, or the screen was behind), and Supabase's Postgres logs show
  "The board changed" for the first
- [ ] Vercel Firewall rate limit on `/api/board-version` (dashboard setting; made-up values are refused, but any `at`
      from the last 15 minutes is still a fresh database read)
- [ ] Email (priority 1): sending through Resend from mail.recdraft.app (working: first test delivered)
  - [ ] Other league emails from the league (e.g. team emails), same sender. Account emails (sign up,
        password reset) stay noreply@mail.recdraft.app
  - [ ] Optional: hello@recdraft.app forwarding to Gmail (Cloudflare Email Routing) for the Contact page
- [ ] Automatic texting through Twilio (set up and working, see docs/done.md); left to do:
  - [ ] Check STOP / START replies
  - [ ] Add the SMS consent checkbox (wording on /sms) to the league's registration form
- [ ] Timer, what happens at 0:00 (priority 3): right now it just stays at 0:00 and flashes until the pick is
      in. Decide: auto-pick from the priority list (see Auto-drafting), skip, or just a sound
- [ ] Auto-drafting (priority 5) (a greyed-out "Coming soon" checkbox is already in League and Draft settings): when a captain's time runs out (or they're marked away), draft the top
      available player from their priority list. Can be turned off in League settings, and per season
      in Draft settings
- [ ] Captain guide video: Part 1 still says "Only you can see it" about My mock draft (regenerate that line)
- [ ] Admin guide video (set up a league, import players, captains and pick limits, run the draft)
- [ ] Leagues running more than one season at once: let the latest-rosters embed show the last N seasons (or pick which)
- [ ] Undo bar for the other deletes too (captains, package deals, sponsors, admins, positions, custom fields)
- [ ] One person or account making more than one mock draft (same player via different emails, a captain also invited, etc.):
      decide whether to allow it, merge them, or count only one toward xRank
- [ ] Mock drafts: "auto-pick by priority list" to simulate the rest
- [ ] League's own address: let a league send people from its own site (e.g. myorg.edu/draft) to its
      RecDraft page. Easiest: a short page we give them to paste / a redirect rule on their site. Later
      maybe custom domains (draft.myorg.edu pointing at RecDraft) or a "latest season" link like
      /bvla/now that always goes to the current draft board

## 3. Go live

- [ ] Vercel Pro once RecDraft is commercial (Hobby is for personal use; also adds Skew Protection)
- [ ] Two-step verification (authenticator app) required for site admins
- [ ] Suspend a league; turn new-league sign-ups on/off

## 4. Before opening it up to other leagues

- [ ] Youth leagues / privacy ("Youth mode", league-only, shown as "Coming soon" in League settings): a league setting for who can see its public pages, e.g.
      Public (today) · Names only (no photos, custom fields or history to the public) · Private (only
      people with access: admins, captains, and invited viewers or a share code, e.g. parents).
      Private and names-only pages also ask search engines not to list them. Check what applies to
      storing kids' info (parents as contacts, photos) before marketing to youth leagues
- [ ] Check with a lawyer about the Terms and Privacy pages (or use a terms service). Fill in `src/lib/legal.ts`
      (business name, governing state, notice email). Ask about: the $50 liability cap, arbitration/class-action
      waiver, age rules (18+ admins, 13+ captains), youth leagues and parental consent (COPPA), text-message
      consent once RecDraft sends texts itself (TCPA), and state privacy laws once paid

## 5. Business

- [ ] Payments: lean toward a one-time flat fee per league (maybe by number of teams or players) rather
      than monthly subscriptions. Decide what's free vs paid, then add a payment service (e.g. Stripe),
      payment/refund terms, and a plan field per league that the Site admin dashboard can change
