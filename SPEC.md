# RecDraft — Product Spec

Live draft boards for recreational leagues: captain picks, snake or linear drafts, any sport.
Live at https://recdraft.app. Built first for our own volleyball league (`/bvla`), and
designed so other leagues can use it (invite-only beta for now).

This describes the app as it works today. Open work and ideas live in TODO.md.

## Hierarchy

```
League            (settings, positions, player fields, admins, sponsors, logo)
 └─ Season        (draft settings that override the league's, roster, captains, draft)
     ├─ Team      (one per captain)
     ├─ Pick      (draft board cells)
     ├─ Trade     (after the draft)
     └─ Mock draft (the league's, and each captain's own)
Player            (belongs to a league, reused across seasons)
 ├─ Contact info  (phone, email; stored separately, restricted access)
 ├─ Photo         (the circle, plus the original it was cut from)
 └─ History       (round/pick/team per past season, imported or from locked drafts)
```

## Roles and login

| Role | Login | Can do |
|---|---|---|
| Site admin | Email + password; two founders from `SITE_ADMIN_EMAILS`, more can be invited | Everything, in every league: open any league (logged), add/remove league owners, approve access requests, contact inbox, email/texting status |
| Owner | Email + password (or login link) | Everything an admin can, plus add/remove admins and owners. A league always keeps at least one owner |
| Admin | Email + password (or login link) | Everything in their league: settings, players, seasons, run the draft, undo, edit, lock, crown champions |
| Captain | Permanent captain link (`/c/<token>`), valid until the season is archived; sent by email and/or text | Queue, pick on their turn, rename their team, propose/accept trades, own mock draft, teammates' contact info once locked |
| Public | None | Draft boards, player cards (never contact info), league page, analytics, roster images |

- **Invite-only beta:** people request access from the home page; a site admin approves and
  emails an invite. Only approved people, site admins and owners can create leagues.
- **Admins who play:** "Also a player" links an admin's login to their player record, so
  they captain with the same login. It links itself when the login email matches exactly
  one player's email; owners can set it for any admin.
- **Passwords:** "Secure password change" is on (changing a password needs a recent login).
  Forgot password sends a reset email, then returns to the login page.
- League addresses are unique across the site; reserved words (admin, live, analytics…)
  can't be used for leagues or seasons.

## League settings

Settings pages save themselves: switches and choices save right away, typed boxes when
you click away or press Enter, with a Saving… / Saved pill.

- League name, optional homepage link (shown on boards), logo
- **Default sort:** first name (default) or last name, used everywhere players are listed
- **Show player photos on draft boards** (off shows initials)
- **Private league:** only its admins can see the league and its players
- Youth mode and Auto-draft: shown as "Coming soon"

New seasons start from these defaults, and each season can override them:

- **Teams** (one per captain) and **rounds** (= roster size)
- **Draft format:** snake or linear
- **Reverse the final round**
- **Captains play on their own team** (fill a roster spot in a round set per season) or only coach
- **Players per season:** exactly enough to fill every team, or at least enough (extras undrafted)
- **Draft order:** shuffle on start (reshuffle until the first pick) or set manually
- **Positions** (optional): name, color and exact count per team (blank = any)
- **Player info fields:** number, short text or choice list; shown on player cards and usable as filters
- **Sponsors:** logo + optional link, shown at the bottom of the league page and boards; a
  season can use its own list

## Players

- Belong to the league; active/inactive (only active players go on new seasons)
- Addressed by id (`/bvla/admin/players/<id>`); a **slug** (from the name, editable) matches CSV imports
- **Contact info:** phone and optional email; one email and one phone per player per league.
  Only admins and (after lock) the player's captain see it; never public
- **Photos:** upload, paste or bulk import (files or a .zip, matched by file name). Non-square
  photos are positioned in a circle (drag, slider or scroll wheel). The original is kept, so the
  ✎ on a photo re-positions it later. Click a photo to see it bigger
- **Players table:** bulk editing, search (counts follow the search), Active/Inactive/All,
  bulk mark active/inactive (only the change that applies)
- **CSV import/export:** preview of every change (approve each), "is this a new person?" questions
- **Duplicates:** likely duplicates (names, nicknames, same email/phone) show in **Merge & fix**;
  merge one into another (seasons, picks, history move over) or mark them different people
- **History:** every season they played (Season · R2 (#18) · Team · Captain), ★ when captain,
  🏆 icon when their team won, 🔗 with package-deal partners

## Seasons

- Name, address (`2027-spring`), start and end month, optional link (shown on the board)
- Start from a previous season (imported ones too): copies settings and, optionally, its active
  players, positions, captains and package deals
- New seasons start **private** (admins only, no captain links) until made public
- **Roster:** check players in; position per season; count rules enforced
- **Captains:** captain's round; team name optional (default "Team Alex", or "Team AlexR" /
  "Team AlexK" when captains share a first name); names must be clearly different from other
  teams' (near-duplicates like "Fuzzy Dice" / "Fuzzzy Die" are refused). Captains need a phone
- **Package deals:** a captain's (in a set round) or between regular players (🔗 on the roster);
  a player can have several; deals must fit team size and position counts
- **Past season import:** from a CSV of draft results (file or paste), settings worked out from
  the file, "same person?" matching, then review/fix the board by dragging. Exported drafts
  use the same format
- Lists: Active seasons and Past seasons (with counts), past ones newest first.
  Finished drafts archive (by hand, or a month after the end month); archived seasons are read-only

## The draft

- **Start Draft** → order (shuffle or set manually) → captains and captain deals filled in at
  their rounds. Captain links go out by email and/or text. Cancel draft resets it
- Pick order follows the format and reverse-final-round setting
- **Position counts are hard rules for everyone**, checked ahead (a team can only take what
  still fits)
- **Forced picks fill themselves** (the only player a team can take, or a deal that fits only
  one team); undo takes them back
- **Regular-player package deals:** drafting one pauses the draft; everyone sees "Team Casey
  drafted Jordan Lee, who is packaged with Sam Patel. Waiting for the admin to place Sam Patel."
  while the admin picks the partner's round
- **Pick timer:** 1–5 minutes (default 2), started/paused/changed by the admin from the board;
  red glow in the last 10 seconds. At 0:00 it waits (auto-draft is TODO)
- **Captains:** pick on their turn; **My queue** (+ on the Players tab, drag to reorder),
  filters by position and choice fields, "Draft #1 in my queue" on their turn
- **Admins:** pick for any team, undo, rearrange the board (Edit board, also mid-draft)
- **Lock:** when every pick is in, admins lock the results (writes draft history); unlock to fix
  until archived

## Draft board

- Public at `/<league>/<season>`; phones and TV; live updates; LIVE badge while drafting
- `/<league>/live` goes to the running draft (none → league page, several → a short list)
- Cells colored by position; ★ and a gold ring on captains; 🔗 on package-deal players (no pick number)
- Tabs: Board, Mock draft, My mock (captains), Teams, Players; Undrafted list under the board
- Player card: photo (tap to enlarge), position, fields, history, package-deal partners; contact
  info for the player's captain after lock
- Trade history at the bottom; 🏆 next to the champion team's name
- **Download rosters ⤓** (once every pick is in, anyone): an image of every team in its own color,
  captain first under their position with a gold C, players by position, alphabetical, no picks
  or rounds. Title "League – Season", footer "Made with RecDraft · recdraft.app"

## After the draft

- **Captain summary:** their team by position. After lock: contact info with copy buttons,
  **Add to contacts** (pick who, downloads a contact file), **Text team** / **Email team**
- **Trades:** after every team is full and before lock. Captain proposes N-for-N, the other
  captain accepts, an admin approves; approving swaps board spots (earliest for earliest).
  **Trade approval** (league default, per-season override): Captain (goes through when the other
  captain accepts) or Captain + Admin (default)
- **Renaming:** admins and captains before lock; after lock the captain (until archived), and
  admins on the Captains page. History follows the new name
- **Champion:** once locked (archived and imported seasons too), an admin picks the winning
  team on the season page; changing it needs Change + "Are you sure?". Shown with the 🏆 icon

## Mock drafts

- League mock: admins (or anyone sent a guest link `/m/<token>`, by email or text) arrange a
  full mock board by dragging; editable until the draft starts, then shown as a tab
- Captains get their own private mock (My mock), optionally starting from the league's

## Analytics

Public at `/<league>/analytics` (follows season privacy), from every locked or imported
draft, "(since September 2022)". "Show top N" sets how many places each list shows; ties share
a place and scrolling boxes hold the extras.

- Totals: seasons drafted, players, picks made, champions crowned
- Player records: most seasons, most championships, most consistent draft spot, most #1
  overall picks (excluding captains and package deals), longest streak, most captains played
  for, biggest risers/drops (consecutive seasons)
- Captains: most championships as captain, most times captain, favorite picks (🔗 when mostly
  package deals), winning draft spot
- Rounds: who's been taken in each round most, with % of their drafts; ▶ shows the rest
- League: new vs returning players, best and winning duos, winning trios/quartets
- Positions: who goes early adjusted for roster mix (heat map), how fast each position
  disappears, first and last of each position, when teams take their first of each position
  (every team vs champions), how early each position goes, first off the board, top 3 at each
  position

## Messages

- **Email** through Resend from `mail.recdraft.app`; league emails come "from" the league
  ("BVLA via RecDraft"). Login/reset emails go through Supabase's SMTP (Resend)
- **Texting** through Twilio (A2P 10DLC, approved): captain links and mock-draft links. Opt-in
  terms on `/sms`; STOP/START handled by Twilio
- Admins see a yellow banner when email or texting can't send; site admins can Test connection

## Home and site pages

- Home: Find your league, Join draft (captains), Admin
- Footer: About, Contact, Report a problem, Terms, Privacy; contact messages go to the site
  admin inbox and are emailed to site admins
- Light/dark theme: a sun and a moon in the footer; follows the device until one is picked
- Open pages notice a new deploy and reload (or ask first if something was typed); imports and
  bulk photos keep their work through it

## Not built yet

Auto-draft and what happens at 0:00, auction drafts, multiple positions per player, youth mode,
payments. See TODO.md.

## Stack

Next.js 16 (App Router, TypeScript, Tailwind) + Supabase (Postgres with row-level security,
Auth, Realtime, Storage), hosted on Vercel. Pushes to `main` deploy the site and apply database
migrations automatically (Supabase GitHub integration). Email: Resend. Texting: Twilio.

Live drafts: how boards stay fresh, what we learned under load, and the rules for keeping them fast are in
[PERFORMANCE.md](PERFORMANCE.md).
