# RecDraft to-do

Running list, ordered from "finish the app" to "run it as a business". Work top to bottom.
Checked items stay for a bit so we can see recent progress.

Every time you pull: `npx supabase db push --remote` if there's a new migration.

## 1. Finish the MVP

- [x] Captain priority list: + List on players, drag to reorder, sort by position / A–Z / My list, filters on
      choice fields, "Draft #1 on my list" when it's your turn (no auto-pick; only that captain sees it)
- [x] Captain team summary: contacts, Text team and Email team (after the draft, whole team)
- [x] Join draft page: captain enters their email, gets a login link if it matches a captain
- [x] After Start Draft: "Send login links to captains?" pop-up on the board (email and/or text, at least
      one); captains need a phone and email
- [x] Admins who captain: "Also a player" on the Admins page (link your login to your player)
- [x] Captain Summary tab: appears first once their team is full; contacts, Add to contacts (.vcf),
      Text team / Email team after lock
- [ ] Link package deals from the player page (past seasons)

- [ ] Edit board after an approved trade puts traded players back on their drafting team (decide: keep trades or warn)

## 2. First after the MVP

- [ ] Email (priority 1): Resend on recdraft.app, connected in Supabase → Authentication → SMTP Settings
      (sender noreply@recdraft.app). Needed before anyone besides you gets email (admin invites, captain links)
  - [ ] League emails from the league: send captain links (and later team emails) ourselves through
        Resend's API, from e.g. "BVLA via RecDraft <noreply-bvla@recdraft.app>", with the login link made by
        Supabase (generateLink). Account emails (sign up, password reset) stay noreply@recdraft.app
  - [ ] With the same provider: email the site admins when a contact message comes in
        (the inbox and red count already work without it)
  - [ ] Update Supabase email templates to the `/auth/confirm` links in the README (may unlock once
        custom SMTP is connected). Until then, email links only work in the same browser that requested them
- [ ] Automatic texting (priority 2): send captains' login links by text automatically through a texting
      service (e.g. Twilio: a few cents a text, plus US business-texting registration). Today the
      "Send captain links" pop-up shows Text as "Coming soon" (a tap-to-text version is built but hidden)
- [ ] Timer, what happens at 0:00 (priority 3): right now it just stays at 0:00 and flashes until the pick is
      in. Decide: auto-pick from the priority list (see Auto-drafting), skip, or just a sound
- [ ] Sponsor links (priority 4) (league setting): upload a sponsor logo + link; tapping the logo opens the link.
      Shown at the bottom of the league home page and the live draft board. Phones: one column, logos
      full width. Desktop: centered rows that wrap to a new row instead of getting cut off (reflows on
      resize). Order set in League settings
- [ ] Auto-drafting (priority 5): when a captain's time runs out (or they're marked away), draft the top
      available player from their priority list. Can be turned off in League settings, and per season
      in Draft settings
- [ ] Captains' own mock drafts: reuse `src/components/mock-draft-editor.tsx` (`mock_drafts.team_id` is ready
      for it), plus "auto-pick by priority list" to simulate the rest
- [ ] League's own address: let a league send people from its own site (e.g. myorg.edu/draft) to its
      RecDraft page. Easiest: a short page we give them to paste / a redirect rule on their site. Later
      maybe custom domains (draft.myorg.edu pointing at RecDraft) or a "latest season" link like
      /bvla/now that always goes to the current draft board

## 3. Go live

- [ ] Let search engines in: set ALLOW_INDEXING=true where the site is hosted (until then every page is noindex)
- [ ] One email per player: once testing is done, don't allow two players in a league to share an email
      (right now it's allowed so one person can test several captains)

- [ ] Deploy (e.g. Vercel) and pick a domain; update Supabase Site URL and redirect URLs; add
      SITE_ADMIN_EMAILS to the hosting settings
- [ ] Two-step verification (authenticator app) required for site admins
- [ ] Supabase → Authentication → Sign In / Providers → Email → "Secure password change" on (if not already)
- [ ] Suspend a league; turn new-league sign-ups on/off

## 4. Before opening it up to other leagues

- [ ] Youth leagues / privacy: a league setting for who can see its public pages, e.g.
      Public (today) · Names only (no photos, custom fields or history to the public) · Private (only
      people with access: admins, captains, and invited viewers or a share code, e.g. parents).
      Private and names-only pages also ask search engines not to list them. Check what applies to
      storing kids' info (parents as contacts, photos) before marketing to youth leagues
- [ ] Check with a lawyer about the Terms and Privacy pages (or use a terms service)

## 5. Business

- [ ] Payments: lean toward a one-time flat fee per league (maybe by number of teams or players) rather
      than monthly subscriptions. Decide what's free vs paid, then add a payment service (e.g. Stripe),
      payment/refund terms, and a plan field per league that the Site admin dashboard can change

## Done

- [x] Draft engine (order, locked rounds, position limits, trades) with tests
- [x] Admin mock draft (shuffle or fixed order, drag and drop, Clear), shown as a Mock draft tab once saved
- [x] Private seasons: new seasons start private (admins only, no captain links) until made public
- [x] Pick timer: admin starts/pauses it and changes its length mid-draft (30s–5 min, default 2 min in
      Draft settings); red glow around the screen with 10 seconds left
- [x] Trades after the draft: captain proposes N-for-N, other captain accepts, a league admin approves; open trades cancel on lock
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
- [x] Player draft history lines: Season - Round (#pick) - Team - Captain; season bubbles on the player page
- [x] Site admin: SITE_ADMIN_EMAILS + invited site admins, /system dashboard, open any league (banner, logged)
- [x] Account page to set/change a password
- [x] League admin pages under the league (/bvla/admin/...); old links forward; blocked league/season names
- [x] Footer: About, Contact, Report a problem, Terms, Privacy; contact messages in the Site admin inbox with a red count
