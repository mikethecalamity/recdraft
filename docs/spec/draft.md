# The draft

Part of the [product spec](../../SPEC.md).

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
  info for captains after lock (whose, by league setting)
- Trade history at the bottom; 🏆 next to the champion team's name
- **Download rosters ⤓** (once every pick is in, anyone): an image of every team in its own color,
  captain first under their position with a gold C, players by position (no position headings if nobody
  has one), alphabetical, no picks or rounds. Title "League – Season", footer "Made with RecDraft · recdraft.app"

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
