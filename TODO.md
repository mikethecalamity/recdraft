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
- [x] Package deals on the season Roster page (🔗), shared with the Captains page; regular-player deals (chains allowed) pause the draft until an admin places the partner; more than one deal per player

- [x] Edit board vs trades: approving a trade now swaps board spots (earliest for earliest), so Edit board keeps them; Edit board also works mid-draft

## 2. First after the MVP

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
- [ ] Automatic texting (priority 2): send captains' login links by text automatically through a texting
      service (e.g. Twilio: a few cents a text, plus US business-texting registration). Today the
      "Send captain links" pop-up shows Text as "Coming soon" (a tap-to-text version is built but hidden)
- [ ] Timer, what happens at 0:00 (priority 3): right now it just stays at 0:00 and flashes until the pick is
      in. Decide: auto-pick from the priority list (see Auto-drafting), skip, or just a sound
- [x] Sponsor links (priority 4) (league setting): upload a sponsor logo + link; tapping the logo opens the link.
      Shown at the bottom of the league home page and the live draft board. Phones: one column, logos
      full width. Desktop: centered rows that wrap to a new row instead of getting cut off (reflows on
      resize). Order set in League settings
- [x] Auto-fill forced picks: the only player a team can take, or a package deal that fits only one team's open spots exactly (exact-count seasons); undoing the pick that led to them takes them back
- [ ] Auto-drafting (priority 5): when a captain's time runs out (or they're marked away), draft the top
      available player from their priority list. Can be turned off in League settings, and per season
      in Draft settings
- [x] Guest mock draft link (/m/<token>): send someone (email or a league player) a link to make the league's
      mock; editable until the draft starts, then read-only; admins can edit the mock until the season is locked
- [x] Captains' own mock drafts (My mock tab before the draft, private, can start from the league's mock)
- [ ] Mock drafts: "auto-pick by priority list" to simulate the rest
- [ ] League's own address: let a league send people from its own site (e.g. myorg.edu/draft) to its
      RecDraft page. Easiest: a short page we give them to paste / a redirect rule on their site. Later
      maybe custom domains (draft.myorg.edu pointing at RecDraft) or a "latest season" link like
      /bvla/now that always goes to the current draft board

## 3. Go live

- [ ] Let search engines in: set ALLOW_INDEXING=true where the site is hosted (until then every page is noindex)

- [ ] Deploy (e.g. Vercel) on recdraft.app (DNS on Cloudflare, records "DNS only"); update Supabase Site URL and redirect URLs; add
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
- [ ] Check with a lawyer about the Terms and Privacy pages (or use a terms service). Fill in `src/lib/legal.ts`
      (business name, governing state, notice email). Ask about: the $50 liability cap, arbitration/class-action
      waiver, age rules (18+ admins, 13+ captains), youth leagues and parental consent (COPPA), text-message
      consent once RecDraft sends texts itself (TCPA), and state privacy laws once paid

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
- [x] Active/inactive players (bulk checkboxes on Players); only active players go on new seasons;
      past-season imports add new players as inactive
- [x] Invite-only beta: home page Request access → Site admin inbox → Approve & email invite; only approved
      people, site admins and league owners can create leagues; logged-in admins see Go to your leagues
- [x] One email and one phone number per player in a league (database rule + clear messages, CSV preview too)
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
