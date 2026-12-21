---
name: pick-saving
description: Formal check that draft picks save safely under concurrency (two people at once, stale screens, undo, reshuffle, package deals, pause). Use whenever a change touches makePick, undoLastPick, placeDealPartners, startDraft, record_picks/start_draft SQL, or the draft engine rules they call (currentSlot, stalePick, validatePick, forcedPicks, dealGroup, lastUndoablePick, openRounds, buildPickOrder).
---

# Pick saving: formal check

## The property, in plain words

Every pick slot is filled at most once, by the team the slot belongs to, only when every earlier slot is filled,
and only for the slot the person's screen showed, even when several people act at the same moment or a screen
is out of date. If it breaks, a team loses a turn, gets an extra player, or a package deal is split.

## How it works

`verification/pick-saving/model.ts` is a small model of the database writes. Each step is one trip to the database
in the real code, so the checker can interleave them the way concurrent requests can, and it tries **every order**
of every actor's steps (breadth-first, so a failure prints its shortest path). All draft rules come from the
real engine in `src/lib/draft` (imported, not copied), so a change to those rules is checked automatically.
TLA+ was not used: it would need a separate download and a hand copy of the draft rules.

Run (about 45 seconds; everything should pass):

```
npx vitest run --config verification/pick-saving/vitest.config.mts
```

It is not part of the normal `npx vitest run` (that only picks up `*.test.ts`).

## What maps to what

| Model (`model.ts`) | Real code |
|---|---|
| `OPS.pick` steps: screen look, `readSeason`, `readFirst`/`readSecond`, write | `draft-board.tsx` `draft()` sends `saw`; `makePick` → `loadForPick` (seasons row, then `loadSeasonData`, whose picks and teams queries run side by side, so either can come first); checks; `savePicks` → `record_picks` RPC (one transaction: `lock_board` locks the season row and refuses with `RD409` if status, waiting deal, picks or draft slots differ from what was read) |
| `insert()` all-or-nothing, rejects duplicate overall/player | `picks` unique `(season_id, overall)` and `(season_id, player_id)` (`20261210000000_initial_schema.sql`); error 23505 → `STALE_PICK` |
| `OPS.undo`: reads, then one checked step | `undoLastPick` → `undo_pick` RPC (`lock_board`, delete the pick and its `deal_of` picks, season change, one transaction) |
| `OPS.placeDeal`: reads, then one checked step | `placeDealPartners` → `savePicks` (partners + `forcedPicks` + clearing `pending_deal`, one `record_picks` transaction) |
| `OPS.reshuffle`: one atomic step | `startDraft` (`admin/seasons/season-actions.ts`) → `start_draft` SQL (`20261221100000_start_draft_one_step.sql`, locks the season row too) |
| `boardAsRead` | `lock_board` in `20261220110000_picks_check_board.sql`; `boardRead` in `[league]/[season]/actions.ts` builds what was read |
| `OPS.pause` | `pausePicks` (`picks_paused`) |

`paused` stands for `picks_paused` or a paused clock (`clock_paused_ms`): makePick refuses captains for either.

Properties (`Property` in `model.ts`): `AtMostOnce`, `RightTeam` (pick's team = the slot's team in the current
order), `InTurn` (no earlier open slot when a pick saves), `OnlyTheSlotOnScreen` (stale-pick guard),
`NotWhileDealWaits`, `NoOrphanDealPicks` (checked only when no request is mid-way).

## Scope and bounds

- 2 teams × 4 rounds, snake, captains locked in round 1, one regular-player package deal (x–y), exact counts,
  no positions. Scenarios in `explore.check.ts`: picking (2 captains + admin picking, placing deals, pausing),
  reshuffle at the first pick, undo during picks, two admins (undo vs placing partners). Each actor does 1–2 actions; screens tap from b, c (regular) and x (package deal), to keep the search in memory. The test fails if the search hits its state limit.
- Not modeled: the pick clock times, trades, Edit board (`rearrange_picks`), cancel/lock/unlock, positions.
  `startDraft` is one step (order, locked and forced picks, fresh clock) since `20261221100000_start_draft_one_step`.
- A pass covers these scenarios at these sizes, not every season shape.

## Reading results

- `pick saving: holds today` must pass. A failure here after your change is a new bug: the message lists the
  steps, in the code's words, that break it.
- `the three races found on Dec 20 stay fixed` must pass: a failure means a change brought one back.
- `each property can fail` must pass: it proves the checks still bite (broken variants: `noUniqueConstraint`,
  `noStaleGuard`, `noPendingCheck`, `noBoardCheck`).
- Real bug or model error? Walk the printed steps against the table above. If a step can't happen in the real
  code (e.g. the model splits something the code does in one transaction), fix the model, not the property.

## Races found and fixed (Dec 20, 2026)

The tests under `the three races found on Dec 20 stay fixed` failed before the board check existed:

1. **Reshuffle vs first pick:** a pick read before a reshuffle saved for the team whose slot it no longer was.
2. **Undo vs pick:** a pick read before an undo saved at the next slot with the undone slot open (and while a
   waiting package deal was still set, between undo's two writes).
3. **Undo vs placing partners:** partners were placed after the pick that brought them was undone (split deal).

The fix: every save goes through `lock_board` (season row lock + "is the board as I read it?"), and undo and
partner placement are single transactions. The `noBoardCheck` variant shows each race coming back without it.

Since `20261220130000_board_check_required` the check can't be skipped: `lock_board` refuses a save without
`p_expect` (RD400), and the app no longer has an unchecked fallback.

## When the code changes

- Changing the order or atomicity of database writes in the mapped functions: update the matching `OPS` steps so
  each step is still one database trip, then rerun.
- Adding a new way to write picks or change `draft_slot`/`pending_deal`/`status`: add an op and a scenario.
- Covered files: `src/app/[league]/[season]/actions.ts` (makePick, loadForPick, boardRead, savePicks, undoLastPick,
  placeDealPartners, pausePicks, clockReset), `src/app/[league]/admin/seasons/season-actions.ts` (startDraft),
  `src/lib/draft/*` (rules used above),
  `supabase/migrations/20261216150000_record_picks.sql`, `20261220110000_picks_check_board.sql`,
  `20261220130000_board_check_required.sql`, `20261221100000_start_draft_one_step.sql` (start_draft),
  `20261210000000_initial_schema.sql` (picks constraints).
- **Sync commit: 6a039e0.** Before moving it forward, run `git log 6a039e0..HEAD -- <covered files>`, confirm the
  table above still describes the code, rerun, then update this line.
- To bring the check back in line after unchecked changes, use `/maintain-formal-verification-skill`.
