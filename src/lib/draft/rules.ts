import { currentSlot, lockedPlayers } from "./order";
import type { Id, Pick, Result, SeasonSetup, Slot } from "./types";

/**
 * Players a team has or will have: its picks plus captains/package deals locked into
 * later rounds. Counting locked players up front is what makes the position rule
 * look ahead correctly.
 */
export function teamRoster(setup: SeasonSetup, picks: Pick[], teamId: Id): Id[] {
  const ids = new Set(picks.filter((p) => p.teamId === teamId).map((p) => p.playerId));
  for (const l of lockedPlayers(setup)) if (l.teamId === teamId) ids.add(l.playerId);
  return [...ids];
}

export function positionCounts(setup: SeasonSetup, playerIds: Id[]): Record<Id, number> {
  const counts: Record<Id, number> = {};
  for (const id of playerIds) {
    const pos = setup.playerPositions[id];
    if (pos) counts[pos] = (counts[pos] ?? 0) + 1;
  }
  return counts;
}

/** Positions with a count per team. 0 or missing means "any number" (no quota). */
export function quotaPositions(setup: SeasonSetup): [Id, number][] {
  return Object.entries(setup.positionLimits).filter(([, limit]) => limit > 0);
}

/**
 * Spots still needed at each counted position (positions without a count aren't listed).
 * Counted positions are exact: every team ends with exactly that many.
 */
export function positionNeeds(setup: SeasonSetup, roster: Id[]): Record<Id, number> {
  const counts = positionCounts(setup, roster);
  return Object.fromEntries(quotaPositions(setup).map(([pos, limit]) => [pos, limit - (counts[pos] ?? 0)]));
}

export function draftedPlayerIds(setup: SeasonSetup, picks: Pick[]): Set<Id> {
  const ids = new Set(picks.map((p) => p.playerId));
  for (const l of lockedPlayers(setup)) ids.add(l.playerId);
  return ids;
}

/** Can this team add this player, ignoring whose turn it is? */
export function canTeamTake(setup: SeasonSetup, picks: Pick[], teamId: Id, playerId: Id): Result {
  if (!setup.playerIds.includes(playerId)) return fail("That player isn't in this season");
  if (draftedPlayerIds(setup, picks).has(playerId)) return fail("That player has already been drafted");

  if (setup.settings.positionsEnabled) {
    const pos = setup.playerPositions[playerId];
    if (!pos) return fail("That player has no position this season");
    const roster = teamRoster(setup, picks, teamId);
    const needs = positionNeeds(setup, roster);
    if (pos in needs) {
      // Counted position: only while it has room
      if (needs[pos] <= 0) return fail("This team's roster is already full at that position");
    } else {
      // Any-number position: only if the team still has enough picks left for its counted positions
      const spotsLeft = setup.settings.rounds - roster.length;
      const stillNeeded = Object.values(needs).reduce((a, n) => a + Math.max(0, n), 0);
      if (spotsLeft - 1 < stillNeeded) return fail("This team's remaining picks are needed for other positions");
    }
  }
  return { ok: true };
}

/** Validate a live pick: right team on the clock, and the player is allowed. */
export function validatePick(
  setup: SeasonSetup,
  order: Slot[],
  picks: Pick[],
  teamId: Id,
  playerId: Id,
): Result & { slot?: Slot } {
  const slot = currentSlot(order, picks);
  if (!slot) return fail("The draft is complete");
  if (slot.teamId !== teamId) return fail("It isn't this team's turn");
  const check = canTeamTake(setup, picks, teamId, playerId);
  return check.ok ? { ok: true, slot } : check;
}

/** Players this team could take right now (for the captain's list and filters). */
export function availablePlayers(setup: SeasonSetup, picks: Pick[], teamId: Id): Id[] {
  return setup.playerIds.filter((id) => canTeamTake(setup, picks, teamId, id).ok);
}

/** Admin swaps the player in an already-made pick. Still bound by position limits. */
export function validatePickChange(setup: SeasonSetup, picks: Pick[], overall: number, newPlayerId: Id): Result {
  const pick = picks.find((p) => p.overall === overall);
  if (!pick) return fail("That pick hasn't been made yet");
  if (lockedPlayers(setup).some((l) => l.playerId === pick.playerId)) {
    return fail("Captain and package-deal picks are set in season settings");
  }
  const others = picks.filter((p) => p.overall !== overall);
  return canTeamTake(setup, others, pick.teamId, newPlayerId);
}

/** The pick an admin's undo removes: the most recent non-locked pick. */
export function lastUndoablePick(order: Slot[], picks: Pick[]): Pick | null {
  const locked = new Set(order.filter((s) => s.lockedPlayerId).map((s) => s.overall));
  return [...picks].filter((p) => !locked.has(p.overall)).sort((a, b) => b.overall - a.overall)[0] ?? null;
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}
