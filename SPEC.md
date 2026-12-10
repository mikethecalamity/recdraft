# RecDraft — Product Spec

Live draft boards for rec leagues: captain picks, snake or linear drafts, any sport.

MVP goal: run our own volleyball league's draft (e.g. `/bvla/2027-spring`). Design for
many leagues later, but don't build multi-tenant extras we don't need yet.

## Hierarchy

```
League            (settings, positions, custom fields, admins)
 └─ Season        (settings that override the league's, captains, roster, draft)
     ├─ Team      (one per captain)
     ├─ Pick      (draft board cells)
     └─ Trade     (post-draft)
Player            (belongs to a league, reused across seasons)
 ├─ Contact info  (stored separately, restricted access)
 └─ History       (round/pick per past season, imported or from completed drafts)
```

## Roles and login

| Role | Login | Can do |
|---|---|---|
| Owner | Email + password (or login link) | Everything an admin can, plus invite and remove admins and make other admins owners. The league creator is the first owner; a league always keeps at least one |
| Admin | Email + password (or login link) | Everything in their league: settings, seasons, players, run draft, undo, edit, lock |
| Captain | Magic link, valid for the whole season; admin can resend | Set priority list, pick on their turn, rename team, propose/accept trades, see contact info |
| Public | None | View board, view player info (never contact info) |

- When the admin starts a draft, they get the option to send magic links to that season's captains.
- **Admins who are also captains:** one login covers both when the admin's account
  email matches their player record's email. They see the admin console plus "Your
  team" / "Join draft" for seasons they captain, and pick from the captain screen like
  everyone else (their turn only, position limits apply). Admin-only powers (pick for
  any team, undo, change picks) stay in the admin console, and every pick records who
  made it. The Admins page shows "Also a player: <name>" when emails match.
- League URL slug is unique across the whole system; signup must reject clashes.

## League settings

- Optional league homepage link, shown on draft boards and the dashboard

Seasons inherit these and can override them. A new season copies settings from the
previous season (or the league defaults if it's the first one).

- **Number of teams** (one per captain), e.g. 8. Caps how many captains a season can have
- **Number of rounds** (= roster size), e.g. 7
- **Draft format:** snake or linear (auction: later)
- **Reverse final round** (checkbox): flips the last round's direction so the team with
  the first overall pick doesn't also get the best final-round pick
- **Captain is on their own team** (checkbox): captain plays vs. coaches. If on, the
  captain fills one roster spot in an admin-assigned round
- **Player count mode** (radio):
  - *Exact:* checked players must equal teams × rounds (and each position teams × its count) (captains and package-deal
    partners included). Can't submit if over or under
  - *At least:* checked players ≥ teams × rounds; extras can go undrafted. Can't submit if under
- **Positions enabled** (toggle): admin defines positions, each with a color and an
  **exact** count per roster (e.g. 5 Hitters + 2 Setters). Counts must add up to rounds
- **Custom player fields:** admin defines name + type:
  - number
  - short text
  - choice list (enum) with admin-defined options

## Admin console layout

- **Your leagues:** each league shows a summary ("2 active seasons · drafting now").
  "Create new league" reveals the form.
- **League dashboard:** Settings, Players and all seasons.
  - Seasons are split into **Active Seasons** and **Past Seasons**. Archiving a season
    moves it to Past Seasons.
  - Sorted by start date, then name as a tiebreak.
  - Each active season has a **Start Draft** button (asks to confirm). A started draft
    can be **cancelled**, which clears its picks and returns it to setup.
- **Players** is its own page: bulk-editable table, CSV import with a downloadable
  example CSV. Each player has their own page with a pencil icon for admins to edit.
- **Each season** has its own dashboard, including its **Draft settings** (the
  season-level overrides of League settings).

## Season settings

- Everything above (overridable)
- Season slug, e.g. `2027-spring`
- Optional season link (schedule, standings…), shown on its board
- Start and end (month and year)
- **Players included:** checkbox list of league players, prefilled from the previous
  season. Enforces the player count mode
- **Player's position this season:** defaults to their last one; can change per season
- **Captains:** each with a locked round (if captain is on own team)
- **Package deals:** at most one per captain: links another player (e.g. significant
  other) with their own locked round. Captain and partner can't share a round
- **Draft order mode** (radio):
  - *Shuffle:* random order on Start; admin can reshuffle until the first pick
  - *Fixed:* on Start, admin enters the order one slot at a time

## The draft

- Captains (if on own team) and package-deal partners appear already filled in on the
  board at their locked rounds; their team's pick in that round is skipped
- Pick order follows the format (snake/linear) and reverse-final-round setting
- **Position limits are hard rules for everyone, admins included.** A pick is allowed
  only if the team can still meet the exact counts with its remaining picks (look-ahead,
  counting locked partners). E.g. if a team has 1 setter and only one open pick left, it
  can only pick a setter
- Captains draft on their phone: list of remaining players, filter by any custom field
  or position, sort by **my priority order** or **alphabetical**
- **Priority list:** each captain ranks players before (and during) the draft
- **Admin controls during the draft:** undo the last pick, change any pick (still within
  position rules), pick for a captain, lock the draft
- When a captain's roster is full → **team summary page** with a **Text Team** button
  that opens the phone's messaging app (`sms:` link) with all teammates' numbers

## Draft board

- Public, at `/<league-slug>/<season-slug>`, no login needed
- Works on phones and on a TV/browser for watching live
- Real-time: picks show up as they happen
- Cells colored by the player's position (that season's position)
- Corner markers: ★ on captains' cells, 🔗 on package-deal players' cells
- Tap a player → player detail: photo, custom fields, draft history grid

## Players

- Belong to the league, reused across seasons; can be skipped for a season
- **Slug:** created once from the name (`mike-smith`, `mike-smith-2`), stays fixed even
  if the name changes, admin-editable. Used to match CSV imports
- Photo (one per player)
- Custom field values
- **Contact info** (phone, email) stored in a separate table. Visible only to admins and
  logged-in captains (any captain, any team, for subs). Never on the public board
- **History grid:** every season of the league; round/pick, colored by that season's
  position; dash for seasons they sat out
- Admin can import players and past draft history by CSV (matched by slug) and edit both in the UI

## Past season import

Create a historical season from a CSV of its draft results, so player history
goes back before RecDraft. Example columns:

```
Pick,Team,Player,Position,Captain
1,Fuzzy Dice (Meanix),Caitlin Drewes,Setter,
5,Cobra Ty (Tyler),Tyler Holl,Setter,Captain
```

- Teams come from the Team column; rounds are worked out from pick numbers and
  team count
- Players are matched to existing players by name with the same "is this a new
  person?" questions as the players import; unmatched names become new players
- Position becomes that season's position (colors in the history grid)
- Fills draft_history (round, pick, position, team) for every player
- **Export** any season's draft in the same format (Pick, Team, Player, Position,
  Captain), so a file can round-trip

## Duplicates and merging

- Adding a player (table row or CSV import) whose name looks like an existing
  player (nickname, shortened name, typo) asks "is this a new person?" first
- A player's page suggests likely duplicates and can merge one into it: seasons,
  picks, captain spots and history move over, blank info is filled in, and the
  duplicate is deleted. Blocked if both were in the same season

## After the draft

- Captains can rename their team until the draft is locked
- **Trades:** only after the draft is complete and before it's locked. Captain A proposes
  N players for N players, captain B accepts, admin approves. Both rosters must still meet
  position limits
- **Lock:** admin locks the season. Then no edits, renames or trades, and the picks
  become players' draft history

## Home page

- **View draft board** (public)
- **Join draft** (captains)
- **Admin console** (when logged in as admin)

## Not in MVP

Auction drafts, pick timers, auto-pick, multiple positions per player, paid plans.

## Stack

Next.js (App Router, TypeScript, Tailwind) + Supabase (Postgres, Auth, Realtime, Storage).
