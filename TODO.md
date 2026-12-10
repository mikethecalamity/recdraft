# RecDraft to-do

Running list. Checked items stay for a bit so we can see recent progress.

## Setup / ops

- [ ] Connect a custom SMTP provider (Resend or Brevo) in Supabase → Authentication → SMTP Settings.
      Needed before anyone besides you gets email (admin invites, captain magic links)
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

## Future

- [ ] Mock drafts: practice boards (admins and captains) that don't touch the real draft or history. Reuse the
      drag-and-drop board editor (`src/components/board-editor.tsx`, rules in `src/lib/board-edit.ts`) to place
      players by hand, plus "auto-pick by priority list" to simulate the rest
