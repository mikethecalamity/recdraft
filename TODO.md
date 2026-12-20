# RecDraft to-do

Running list, ordered from "finish the app" to "run it as a business". Work top to bottom.
Finished items move to Done at the bottom, newest first.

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
- [ ] Captains joining at the same moment (Dec 20 test: 12 links opened together stalled the database ~20s on Nano;
      see PERFORMANCE.md). The board no longer calls the sign-in service on load; each link still makes two sign-in
      calls. Retest just 12 joining at once (a few minutes, not a full draft); if it still stalls, look at fewer
      sign-in calls per link. Draft night: captains open their links a few minutes before the start
- [ ] Cache who's looking per session: each signed-in screen re-checks `site_admins`, `league_admins` and
      `player_contacts` on every reload (~40 requests per pick in the Dec 20 test)
- [ ] Next stress test: try the Dec 20 changes for real (saves now check the board first, migration
      `20261220110000_picks_check_board`; so far only checked in code and against the schema):
  1. Make a pick, then undo it: both save, and other open screens update within a few seconds
  2. Draft a player in a package deal, then place the partners: they land on the team and the draft carries on
  3. Open a captain link as that captain: it signs in. Opened by someone who is an admin (or has a pending admin
     invite) it goes to the admin login instead
  If a pick is refused with "That pick was just made" when nothing else happened, note the time: Vercel's logs show
  `[pick] refused: ...` (board changed, already taken, or the screen was behind), and Supabase's Postgres logs show
  "The board changed" for the first
- [ ] Starting the draft: after `start_draft`, the forced picks and the clock/pending reset are separate unchecked writes
      (`startDraft` in `admin/seasons/season-actions.ts`, `fillForcedPicks`), so a captain's first pick can land in the
      gap. Save them in one checked step like picks
- [ ] Version check during a database outage: every screen retries every 2–3s with no backoff (useLiveRefresh); add
      backoff. Also consider a Vercel Firewall rate limit on `/api/board-version` (made-up values are refused, but any
      `at` from the last 15 minutes is still a fresh database read)
- [ ] Mock draft editor: the Position sort puts players with no position first, not last ("~" sorts before letters;
      `sortPlayers` in `src/lib/mock-editor-logic.ts`, its test is marked `it.fails`)
- [ ] Season start/end month isn't range-checked on the server (`monthField` in `admin/seasons/season-logic.ts` takes
      13 from a hand-made request; the form only offers 1–12)
- [ ] Email (priority 1): sending through Resend from mail.recdraft.app (working: first test delivered)
  - [x] Domain recdraft.app bought (Cloudflare Registrar, DNS on Cloudflare)
  - [x] Resend domain mail.recdraft.app verified (DKIM + SPF/return-path `send`, records "DNS only"),
        open/click tracking off, DMARC TXT `_dmarc` = `v=DMARC1; p=none;`
  - [x] Resend API key: Sending access, mail.recdraft.app only ("Supabase SMTP")
  - [x] Supabase → Authentication → Emails → SMTP Settings: sender noreply@mail.recdraft.app, name RecDraft,
        smtp.resend.com:465, user `resend`, password = the key. Then Rate Limits → ~150 emails/hour
  - [x] Test: Forgot password to an email outside the Supabase team; check delivery in Resend's logs
  - [x] Permanent captain links (/c/<token>, until the season is archived), emailed from the league through
        Resend ("BVLA via RecDraft <noreply-bvla@mail.recdraft.app>"); needs RESEND_API_KEY in .env.local
  - [x] Guest mock-draft links emailed from the league the same way
  - [ ] Other league emails from the league (e.g. team emails), same sender. Account emails (sign up,
        password reset) stay noreply@mail.recdraft.app
  - [ ] Optional: hello@recdraft.app forwarding to Gmail (Cloudflare Email Routing) for the Contact page
  - [x] With the same provider: email the site admins when a contact message comes in
        (the inbox and red count already work without it)
  - [x] RecDraft email templates pasted into Supabase (links go through /auth/confirm)
- [x] Automatic texting through Twilio (Sole Proprietor A2P 10DLC, number (484) 699-0836): campaign approved
      Dec 2026. Turns on by itself (checked every 30 min) or with Test connection on Site admin. Costs about
      $3/month (campaign $2 + number) plus fractions of a cent per text; $20 auto-recharge
  - [x] Real test text sent from a test season (captain links → Text): works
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

## Done

- [x] Dec 20: the board check can't be skipped any more (no unchecked fallback; the database refuses a save without
      it), a tap that doesn't say which pick it was for is refused, and refused picks and undos are logged on Vercel
- [x] Dec 20: captains can't read contacts straight from the database; captain links never sign in an admin
      (site admins mid-setup and pending admin invites included)
- [x] Dec 20: picks, undo and placing package-deal partners check the board before saving (a reshuffle, an undo or
      a second admin mid-save could land a pick on the wrong team, out of turn, or split a deal); formal check in
      verification/pick-saving (`.claude/skills/pick-saving`)
- [x] Dec 20: draft-board.tsx, the season admin actions and the mock draft editor split into smaller files, with tests
- [x] Dec 20: live board lighter per pick (spread-out public screens, one shared build, one message per save,
      lighter pick reads, idle boards every 5 min); see PERFORMANCE.md
- [x] Captains' and admins' boards: the shared part is built once per pick for each look and only their private
      extras per person (buildShared / personalize, Dec 16; was about 540 database requests per pick)
- [x] Captain priority list: + List on players, drag to reorder, sort by position / A–Z / My list, filters on
      choice fields, "Draft #1 on my list" when it's your turn (no auto-pick; only that captain sees it)
- [x] Captain team summary: contacts, Text team and Email team (after the draft, whole team)
- [x] Join draft page: captain enters their email, gets a login link if it matches a captain
- [x] After Start Draft: "Send login links to captains?" pop-up on the board (email and/or text, at least
      one); captains need a phone and email
- [x] Admins who captain: "Also a player" on the Admins page (link your login to your player)
- [x] Captain Summary tab: appears first once their team is full; contacts, Add to contacts (.vcf),
      Text team / Email team after lock
- [x] Package deals on the season Roster page (🔗), shared with the Captains page; regular-player deals (chains allowed) pause the draft until an admin places the partner; more than one deal per player
- [x] Edit board vs trades: approving a trade now swaps board spots (earliest for earliest), so Edit board keeps them; Edit board also works mid-draft
- [x] Captain summary: teammates' contact info only after lock (not even sent to the browser before), copy
      buttons next to each phone and email, no Email line when there isn't one (player cards too)
- [x] Default team names: "Team NateM" / "Team NateG" when captains share a first name (whole last name if
      the initial matches too). Only for seasons not yet locked; locked seasons keep "Team Nate" and their history
- [x] Team names in a season must be clearly different (fuzzy: "Fuzzy Dice" vs "Fuzzzy Die" is refused),
      on the Captains page and when renaming from the board
- [x] New seasons can start from an imported season (captain deals come along in the round the partner was
      drafted); "Also copy its players" takes every active player, contact info or not
- [x] Draft board: no pick number on package-deal players (🔗 only), gold ring on captain boxes; history
      rounds read "R2 (#18)"; tap a player's photo on their card to see it bigger
- [x] 🏆 Season champion: picked on the season page once the draft is locked (archived and imported seasons
      too), one team per season; crown on the board's team name and in player histories
- [x] League settings and Draft settings save themselves (no Save button): switches and choices save right
      away, typed boxes when you click away or press Enter; a Saving… / Saved pill at the bottom. On/off
      settings are switches, choices are segmented controls with an explanation of the picked option
- [x] 📊 Analytics (/<league>/analytics, public; tile on the admin dashboard, link on the league page):
      totals; player records (seasons, 🏆, average pick, 1st-rounders, #1 overall, streaks, captains played
      for, risers/drops); captains (🏆 as captain, times captain + win rate, favorite picks, winning draft
      spot); league (new vs returning chart, positions by average pick, best and winning duos)
- [x] Download rosters ⤓ (season page and public board, once every pick is in): the teams as an image, each
      team its own color (fixed, in draft order), captain on top with a gold C, players by position and
      alphabetical, no picks or rounds. Font: Geist (assets/fonts, SIL Open Font License)
- [x] Captains can rename their own team after the draft is locked (until archived); admins still use the
      Captains page then. Add to contacts asks who to include first
- [x] Roster sheet: captain listed first under their position with the gold C
- [x] League setting "Default sort" (first or last name), used everywhere players are listed: boards,
      Players tab, captain summary, contacts, trades, rosters, mock/board editors, analytics ties, the roster
      image, admin player lists and the CSV export
- [x] Analytics: Rounds drop-downs (rest of each round's top N), positions section, winning trios/quartets,
      #1 overall = first player actually drafted; Players bulk bar only offers the change that applies
- [x] Mock draft links can be texted too (email and/or text)
- [x] Status checks for email (Resend) and texting (Twilio): yellow banner for admins when either is off,
      Email/Texting lines and Test connection on Site admin. Supabase's own login emails (SMTP) can't be
      checked from the app: if those stop, look at Supabase → Authentication → Emails
- [x] Sponsor links (priority 4) (league setting): upload a sponsor logo + link; tapping the logo opens the link.
      Shown at the bottom of the league home page and the live draft board. Phones: one column, logos
      full width. Desktop: centered rows that wrap to a new row instead of getting cut off (reflows on
      resize). Order set in League settings
- [x] Auto-fill forced picks: the only player a team can take, or a package deal that fits only one team's open spots exactly (exact-count seasons); undoing the pick that led to them takes them back
- [x] Captain pick ranges (Captains page, "Picks" next to each captain): a team can be limited to part of the draft order
      (e.g. 1–4); shuffles stay inside the ranges, the tap-in order only offers teams that fit, and start checks it
- [x] Activity log per league (admins, and site admins from /system): board views (once per visitor per 30 min), captain
      link sign-ins, admin sign-ins, picks, queue edits (once per 10 min), renames, trades, mock drafts (captain and link),
      draft start and lock; with IP, rough location and device; kept 90 days
- [x] Privacy policy: mention the activity log (IP address, rough location, device; kept 90 days; seen by league admins)
- [x] Mock drafts (a tile on each season page): the official mock (view / edit) and every captain's own mock,
      read-only for admins; captains are told "only you and your league admins can see it"
- [x] Help pages: /help lists video guides (src/lib/guides.ts), /help/captain plays one, with chapter buttons; Help in the footer
- [x] Captain guide video (public/guide, 720p with captions): offered to captains on their board once per visit until they
      tick "Don't show this again" (saved on their account); a "▶ Guide" pill at the top right of the board (next to the clock) for captains at every stage; the tab row shows a fade and ‹ › arrows when it scrolls
- [x] "What is RecDraft?" video for organizations (1 min, 16:9, public/guide/what-is-recdraft.*): /help/what-is-recdraft,
      first on /help, linked from the FAQ's "What is RecDraft?". Filmed in the Test league's Season 4
- [x] League settings: Privacy card: Youth mode (coming soon; will set and lock the choices below), Show player photos,
      and Contact info for captains after lock (All players, or Their team only)
- [x] Player card and profile: Average / Most recent / Highest / Lowest pick (R3 (#32.6) · Season 2), counting every pick
      (★ / 🔗 next to seasons as captain or in a package deal; ★ when both); the average counts recent drafts more (each older draft 0.75× the next). Players tab
      can sort by Average pick (new players by their spot in the league's mock draft)
- [x] xRank on the Players tab: past drafts as a share of each draft (recent counting more), blended with the official mock and
      captains' own mocks (middle value; untouched copies left out; 3+ mocks); ?? for players with no data; Average pick and
      xRank only show when some players were drafted before
- [x] Custom fields: Sortable toggle (a sort on the Players tab, value under each name; numbers high to low)
- [x] Mock draft editor: Draft / Arrange pill (Draft fills spots in pick order with a tap; switches to Arrange when full), Undo,
      the Players tab sorts (position, A–Z, Average pick, xRank, Sortable fields); only finished mocks count toward xRank;
      Mock drafts page shows Complete / In progress; mock drafts save themselves (no Save button); Draft mode auto-fills
      picks with only one possible outcome, like the real draft; mocks follow every real draft rule (pick limits, positions,
      package deals ask which round for the partner, like the real draft; no-position players blocked; Draft mode greys
      out by the real check)
- [x] Others' mocks: Share gives a read-only link anyone can open (/v/<token>, its own token); invited people's editable link only goes out by Resend link; their
      links stay editable until the draft is locked, then show their mock read-only
- [x] Share button on your own mock (read-only link; captains too). Board: Make mock draft (guests give a name, public seasons;
      captains go to My mock; admins to their own)
- [x] Others' mocks: Actions menu (Share, Resend link, Promote to official, Mark as trusted, Delete); the official mock can be
      someone's own mock (seasons.official_mock_id, shown live); BVLA's guest-made official moved to Steve's own mock
- [x] Guests on the board: email first (a player on file is recognised, no name), confirm it by email, then the mock opens
      and its link is emailed; the board waits and moves on by itself
- [x] Print rosters menu (PNG, GIF, PDF, Print…) and team colors picked on the Captains page (used only on the printout)
- [x] Print latest rosters on the league page; its embed always shows the newest public locked season (by date)
- [x] Old seasons keep their sponsors: league sponsors are copied into a season when it's locked or archived (logos already copy at creation)
- [x] Undo bar for deleting players, seasons and Others mock drafts (the delete runs after ~6 seconds)
- [x] Draft-night sounds: Big reveal per pick on the board, a pop for a captain's own pick, bell button (captains: Off / My picks / All picks)
- [x] Personal mock drafts for non-captains: admins invite people (personal /p/<token> link by email or text) or make their own (Ⓐ);
      listed on Mock drafts with ★ captain / Ⓐ admin; counted in xRank (admins' like captains', invited people's at half)
- [x] Guest mock draft link (/m/<token>): send someone (email or a league player) a link to make the league's
      mock; editable until the draft starts, then read-only; admins can edit the mock until the season is locked
- [x] Captains' own mock drafts (My mock tab before the draft, private, can start from the league's mock)
- [x] /<league>/live: the running draft's board (one live), the league home (none), or a short list to pick
      from (more than one). "live" and "now" are reserved season addresses
- [x] Let search engines in (the ALLOW_INDEXING switch is gone; public pages are indexable)
- [x] Deployed on Vercel at recdraft.app (DNS on Cloudflare, "DNS only"); pushes to main go live in about a
      minute; Supabase Site URL and redirects updated; settings (keys) entered in Vercel
- [x] Open pages notice a new deploy (/api/version, every 2 min and when you come back to the tab) and
      reload themselves, or ask first if something was typed. Imports and bulk photos keep their work
      through the reload. (Vercel Pro's Skew Protection would remove the 2-minute gap)
- [x] Supabase → Authentication → Sign In / Providers → Email → "Secure password change" on
- [x] League setting: show player photos on draft boards (off = initials). First piece of the youth mode below
- [x] Private leagues (Make private on the league dashboard): only admins see the league and its players
- [x] Site admins: add/remove owners of any league (pick an account or invite an email), owner list behind
      Owners ▼; "Founder" for the SITE_ADMIN_EMAILS admins
- [x] "Also a player" links itself when an admin's login email matches a player; owners can set it for anyone
- [x] Player emails are optional (captains need a phone); captain login works without one
- [x] Player pages addressed by id (/bvla/admin/players/<id>); old name links redirect
- [x] Photos keep their original: the ✎ on a player's photo re-positions the circle any time; scroll wheel
      zooms the cropper; bulk photos "Matched by file name"; no Ctrl+V hints (pasting still works)
- [x] Import screens start fresh each visit; past seasons listed newest first; season link under its name
- [x] Forgot password: real reset email, then back to the login page
- [x] No real people's names in examples, placeholders or tests
- [x] Draft engine (order, locked rounds, position limits, trades) with tests
- [x] Admin mock draft (shuffle or fixed order, drag and drop, Clear), shown as a Mock draft tab once saved
- [x] Private seasons: new seasons start private (admins only, no captain links) until made public
- [x] Pick timer: admin starts/pauses it and changes its length mid-draft (30s–5 min, default 2 min in
      Draft settings); red glow around the screen with 10 seconds left
- [x] Active/inactive players (bulk checkboxes on Players); only active players go on new seasons;
      past-season imports add new players as inactive
- [x] Invite-only beta: home page Request access → Site admin inbox → Approve & email invite; only approved
      people, site admins and league owners can create leagues; logged-in admins see Go to your leagues
- [x] One email and one phone number per player in a league (database rule + clear messages, CSV preview too)
- [x] Trades after the draft: captain proposes N-for-N, other captain accepts, a league admin approves; open trades cancel on lock
- [x] Trade approval setting: Captain / Captain + Admin (default), on League settings and each season's Draft settings
- [x] Admins give their first and last name (Account page; admin pages ask until they do); Activity shows names, not team names or emails
- [x] Home page for signed-in admins: Your leagues card, then Find another league
- [x] Account page: Sign out, and Delete account (blocked while the only owner of a league; type your name to confirm)
- [x] Invited site admins (not the founder): name and phone on first visit (/system/setup); site admin access needs a login in the last 24 hours (their own leagues keep working); Site admin log and list show names
- [x] Log in goes home; /admin/login sends signed-in people home
- [x] Site admin two-step login by emailed 6-digit code (invited site admins, after each login; /system/verify)
- [x] Account: change email (confirmation link to the new address) and change password both ask for the current password, unless just in from an email link
- [x] Activity: Who and What filter rows; mock draft views and edits (official and captains' own); mock links named by recipient; admin settings, captains, roster, visibility and draft resets logged
- [x] Activity: settings changes listed as before → after bullets (autosaves merged per 10 minutes)
- [x] Roster: fill-from-season buttons only on an empty roster; Remove all; package deals without rounds. Mock drafts page: captain names, name order
- [x] FAQ page (/faq): 18 approved questions in 5 sections; linked in the footer (after About) and from Help
- [x] Private leagues and seasons work on draft night: captain links, a private board link (/b/<token>, copy, email, reset), polling instead of live updates for non-admins; starting a draft no longer makes a season public
- [x] Board tabs have addresses: /season/mock-draft, /teams, /players (also on private links); the address follows the tab
- [ ] Site admin codes by text: Twilio Verify ($0.05 per successful code + about 1¢ per text); needs a Verify service in Twilio and its ID in Vercel
- [x] Admin accounts, leagues, league settings, positions, player fields, league logo
- [x] Multiple admins with owners, invites, login links
- [x] Players: bulk table, CSV import/export (file or paste, before → after preview), photos (crop to the circle, paste, HEIC), player pages
- [x] Bulk photo import (several files or a .zip): grid, file-name guesses to confirm, every photo assigned or removed before saving
- [x] Duplicate detection ("is this a new person?"), merging players, Merge & fix (count on the Players tile)
- [x] League homepage link and season link on public boards
- [x] Seasons on the league dashboard: Active vs Past, sorted by start month then name; archive (asks first), delete
- [x] Season dashboard + Draft settings (overrides of League settings), start/end month, optional season link
- [x] Season roster: check players in (phone and email required), positions for the season, count rules (exact / at least)
- [x] Captains, locked rounds, package deals; optional team names ("Team <captain>" by default)
- [x] Start Draft → order (shuffle or set manually) → locked picks filled in; Cancel draft resets
- [x] Past season import (file or paste), inferred settings, "same person?" matching, review the board by dragging; export in the same format
- [x] Public draft board at /<league>/<season> (phone + TV), live updates, position colors, player cards, ★/🔗 markers, pre-draft preview
- [x] Picking on the board (captain on the clock or an admin), admin undo, rename teams from the board
- [x] Lock the draft (writes draft history); Unlock; Edit board on a finished draft by drag and drop
- [x] Full board → admin pop-up "lock the draft results?" (+ Lock results button); locked Players tab = draft results;
      admins can still edit the board and team names until archived
- [x] Only finished drafts archive (locks it); archived seasons are read-only; auto-archive after the end month
- [x] Player draft history lines: Season · Round (#pick) · Team · Captain; season bubbles on the player page
- [x] Site admin: SITE_ADMIN_EMAILS + invited site admins, /system dashboard, open any league (banner, logged)
- [x] Account page to set/change a password
- [x] League admin pages under the league (/bvla/admin/...); old links forward; blocked league/season names
- [x] Footer: About, Contact, Report a problem, Terms, Privacy; contact messages in the Site admin inbox with a red count
