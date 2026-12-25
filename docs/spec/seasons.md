# Seasons and mock drafts

Part of the [product spec](../../SPEC.md).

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

## Mock drafts

- League mock: admins (or anyone sent a guest link `/m/<token>`, by email or text) arrange a
  full mock board by dragging; editable until the draft starts, then shown as a tab
- Captains get their own private mock (My mock), optionally starting from the league's
