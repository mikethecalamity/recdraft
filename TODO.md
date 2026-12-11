# RecDraft to-do

Running list. Checked items stay for a bit so we can see recent progress.

## Setup / ops

- [ ] Connect a custom SMTP provider (Resend or Brevo) in Supabase → Authentication → SMTP Settings.
      Needed before anyone besides you gets email (admin invites, captain magic links)
- [ ] With the same email provider: email the site admins when a contact message comes in
      (the inbox and red count already work without it)
- [ ] Update Supabase email templates to the `/auth/confirm` links in the README
      (needs Pro, or may unlock once custom SMTP is connected). Until then, email
      links only work in the same browser that requested them
- [ ] Deploy (e.g. Vercel) and pick a domain; update Supabase Site URL and redirect URLs
- [ ] `npx supabase db push --remote` after pulling any new migration

## Up next: Seasons

- [x] Seasons on the league dashboard: Active vs Past (archive), sorted by start month then name
- [x] Season dashboard + Draft settings (overrides of League settings), start/end month, optional season link
- [x] Season roster: check players in, positions for the season, count rules (exact / at least)
- [x] Captains, locked rounds, package deals
- [x] Start Draft (confirm) → order (shuffle or set manually) → locked picks filled in; Cancel draft resets
- [x] Past season import (Pick, Team, Player, Position, Captain, Package deal; file or paste), infers settings, "same person?" matching, editable URL slugs
- [x] Import step 3: review the board and fix it by dragging (swap, Undrafted tray, empty spots), with live warnings
- [x] Season draft export in the same format
- [x] Checking a player in to a new season needs their phone and email (imported past seasons are exempt)
- [x] Archive/Unarchive asks "Are you sure?"
- [ ] Link package deals from the player page (past seasons)
- [x] Team names optional: blank = "Team <captain>" (follows the captain); admins and the team's captain rename from the board
- [x] Player draft history as lines, newest first: Season - Round (#pick) - Team - Captain (popup shows the last 5)

## Up next: run the draft

- [x] Picking on the board: captain on the clock (or an admin) drafts from player cards; legal picks only; admin undo; draft completes after the last pick
- [x] Lock the draft (writes draft history and package-deal links); Unlock to fix things
- [x] Only finished drafts archive (locks it); archived seasons are read-only; auto-archive after the end month (unless unarchived by hand)
- [x] Delete a season (trash can; not while archived)
- [x] Admin: Edit board on a finished (unlocked) draft: drag and drop, saved all at once; empty spots reopen the draft

## Later

- [x] Public draft board at /<league>/<season> (phone + TV), live updates, position colors, player cards, ★ captain and 🔗 package-deal corner markers, pre-draft preview
- [ ] Captain priority list, sort by my list / A–Z, filters on custom fields
- [ ] Captain team summary + Text Team, rename team, Join draft magic-link page
- [ ] Admins who captain: same login for both (matching email), "Also a player" on the Admins page
- [ ] Trades after the draft (N-for-N, admin approval), before lock
- [x] League homepage link and season link on public boards

## Done

- [x] Draft engine (order, locked rounds, position limits, trades) with tests
- [x] Admin accounts, leagues, league settings, positions, player fields
- [x] Players: bulk table, CSV import/export (file or paste, before → after preview), photos, player pages
- [x] Bulk photo import (several files or a .zip): grid, file-name guesses to confirm, every photo assigned or removed before saving
- [x] Merge & fix for possible duplicates (count on the Players tile)
- [x] Duplicate detection ("is this a new person?") and merging players
- [x] League homepage link
- [x] Multiple admins with owners, invites, login links

## Site admin

- [x] SITE_ADMIN_EMAILS setting + invited site admins; /system dashboard with every league, open any league (banner, logged)
- [x] Account page to set/change a password
- [x] League admin pages live under the league: /bvla/admin/... (old /admin/bvla/... links forward); shared list of blocked league/season names
- [x] Footer: About, Contact, Report a problem; contact messages land in the Site admin inbox with a red count
- [ ] Two-step verification (authenticator app) required for site admins
- [x] Plain-language Terms and Privacy pages (starter text, linked in the footer)
- [ ] Have Terms/Privacy reviewed (lawyer or a terms service) before charging; add payment/refund terms then
- [ ] Suspend a league; turn new-league sign-ups on/off

## Future

- [ ] Youth leagues / privacy: a league setting for who can see its public pages, e.g.
      Public (today) · Names only (no photos, custom fields or history to the public) · Private (only
      people with access: admins, captains, and invited viewers or a share code, e.g. parents).
      Private and names-only pages also ask search engines not to list them. Check what applies to
      storing kids' info (parents as contacts, photos) before marketing to youth leagues
- [ ] League's own address: let a league send people from its own site (e.g. myorg.edu/draft) to its
      RecDraft page. Easiest: a short page we give them to paste / a redirect rule on their site. Later
      maybe custom domains (draft.myorg.edu pointing at RecDraft) or a "latest season" link like
      /bvla/now that always goes to the current draft board
- [ ] Payments: after the MVP. Lean toward a one-time flat fee per league (maybe by number of teams or
      players) rather than monthly subscriptions. Decide what's free vs paid, then add a payment
      service (e.g. Stripe) and a plan field per league that the Site admin dashboard can change

- [ ] Mock drafts: practice boards (admins and captains) that don't touch the real draft or history. Reuse the
      drag-and-drop board editor (`src/components/board-editor.tsx`, rules in `src/lib/board-edit.ts`) to place
      players by hand, plus "auto-pick by priority list" to simulate the rest
