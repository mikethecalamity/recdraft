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

/**
 * Everyone a player's package deals bring along (not counting them): their partners,
 * their partners' partners, and so on.
 */
export function dealGroup(setup: SeasonSetup, playerId: Id): Id[] {
  const links = setup.links ?? [];
  const seen = new Set([playerId]);
  const queue = [playerId];
  while (queue.length) {
    const id = queue.shift()!;
    for (const [a, b] of links) {
      const other = a === id ? b : b === id ? a : null;
      if (other && !seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    }
  }
  seen.delete(playerId);
  return [...seen];
}

/**
 * Can this team add this player, ignoring whose turn it is? A player in a package
 * deal only fits if the whole group does (roster spots and position limits).
 */
export function canTeamTake(setup: SeasonSetup, picks: Pick[], teamId: Id, playerId: Id): Result {
  const one = canTeamTakeOne(setup, picks, teamId, playerId);
  if (!one.ok) return one;
  const drafted = draftedPlayerIds(setup, picks);
  const partners = dealGroup(setup, playerId).filter((id) => !drafted.has(id));
  if (!partners.length) return one;
  // Add them one at a time, as if already picked
  let sim = [...picks, { overall: -1, round: 0, teamId, playerId }];
  for (const [i, id] of partners.entries()) {
    const check = canTeamTakeOne(setup, sim, teamId, id);
    if (!check.ok) {
      return fail(
        partners.length === 1
          ? "They're in a package deal, and this team doesn't have room for their partner too"
          : "They're in a package deal, and this team doesn't have room for everyone in it",
      );
    }
    sim = [...sim, { overall: -2 - i, round: 0, teamId, playerId: id }];
  }
  return one;
}

function canTeamTakeOne(setup: SeasonSetup, picks: Pick[], teamId: Id, playerId: Id): Result {
  if (!setup.playerIds.includes(playerId)) return fail("That player isn't in this season");
  if (draftedPlayerIds(setup, picks).has(playerId)) return fail("That player has already been drafted");
  if (teamRoster(setup, picks, teamId).length >= setup.settings.rounds) return fail("This team's roster is full");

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

export const STALE_PICK = "That pick was just made. The board has been updated.";

/**
 * A tap is for the pick the screen was showing. If that pick is no longer the one on the clock
 * (someone else just made it), the tap must not slide onto the next pick. A tap that doesn't say
 * which pick it was for is refused too (every screen sends the number since Dec 15).
 */
export function stalePick(sawOverall: number | null | undefined, slot: Slot | null): boolean {
  return sawOverall == null || !slot || slot.overall !== sawOverall;
}

/** Validate a live pick: right team on the clock, and the player is allowed. */
export function validatePick(setup: SeasonSetup, order: Slot[], picks: Pick[], teamId: Id, playerId: Id): Result & { slot?: Slot } {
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

/**
 * The pick an admin's undo removes: the most recent non-locked pick. Package-deal
 * partners placed for it aren't picks of their own; undoing it takes them back too.
 */
export function lastUndoablePick(order: Slot[], picks: Pick[]): Pick | null {
  const locked = new Set(order.filter((s) => s.lockedPlayerId).map((s) => s.overall));
  return [...picks].filter((p) => !locked.has(p.overall) && p.dealOf == null).sort((a, b) => b.overall - a.overall)[0] ?? null;
}

/** A team's open rounds: spots not locked or picked yet (where an admin can place a package-deal partner). */
export function openRounds(order: Slot[], picks: Pick[], teamId: Id): number[] {
  const made = new Set(picks.map((p) => p.overall));
  return order.filter((s) => s.teamId === teamId && s.lockedPlayerId == null && !made.has(s.overall)).map((s) => s.round);
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/**
 * Picks the draft can make on its own because there's only one possible outcome
 * (no choices skipped), repeated until none are left:
 * 1. The team on the clock can legally take exactly one player. If that player is
 *    in a package deal, their partners have to fill exactly the team's other open
 *    spots (otherwise an admin would have to pick rounds, so it stops).
 * 2. Every player has to be drafted (exact count) and a player or package-deal
 *    group fits only one team, whose open spots it fills exactly.
 * Returns the new picks in order; empty when nothing is forced.
 */
export function forcedPicks(setup: SeasonSetup, order: Slot[], picks: Pick[]): Pick[] {
  const added: Pick[] = [];
  let current = [...picks];
  for (let guard = 0; guard < order.length; guard++) {
    const step = nextForced(setup, order, current);
    if (!step.length) break;
    added.push(...step);
    current = [...current, ...step];
  }
  return added;
}

function openSlots(order: Slot[], picks: Pick[], teamId: Id): Slot[] {
  const made = new Set(picks.map((p) => p.overall));
  return order.filter((s) => s.teamId === teamId && s.lockedPlayerId == null && !made.has(s.overall));
}

const pickAt = (slot: Slot, playerId: Id): Pick => ({ overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId });

function nextForced(setup: SeasonSetup, order: Slot[], picks: Pick[]): Pick[] {
  const slot = currentSlot(order, picks);
  if (!slot) return [];
  const pool = new Set(draftPoolIds(setup));
  const drafted = draftedPlayerIds(setup, picks);
  const undraftedGroup = (id: Id) => [id, ...dealGroup(setup, id).filter((x) => !drafted.has(x))];

  // 1. Only one player the team on the clock can take
  const options = availablePlayers(setup, picks, slot.teamId).filter((id) => pool.has(id));
  if (options.length === 1) {
    const [first, ...partners] = undraftedGroup(options[0]);
    const rest = openSlots(order, picks, slot.teamId).filter((s) => s.overall !== slot.overall);
    if (!partners.length) return [pickAt(slot, first)];
    if (partners.length === rest.length) return [pickAt(slot, first), ...partners.map((id, i) => pickAt(rest[i], id))];
  }

  // 2. Everyone gets drafted, and a player or group fits only one team, exactly. Placed only once it's
  // that team's turn (not the moment it's certain), so the board fills in order
  if (setup.settings.countMode !== "exact") return [];
  const seen = new Set<Id>();
  for (const id of pool) {
    if (drafted.has(id) || seen.has(id)) continue;
    const group = undraftedGroup(id);
    group.forEach((x) => seen.add(x));
    const teams = setup.teams.filter((t) => canTeamTake(setup, picks, t.id, id).ok);
    if (teams.length !== 1 || teams[0].id !== slot.teamId) continue;
    const open = openSlots(order, picks, teams[0].id);
    if (open.length === group.length) return group.map((x, i) => pickAt(open[i], x));
  }
  return [];
}

/** Players up for drafting (coach-captains aren't on rosters). */
function draftPoolIds(setup: SeasonSetup): Id[] {
  if (setup.settings.captainOnTeam) return setup.playerIds;
  const captains = new Set(setup.teams.map((t) => t.captainPlayerId));
  return setup.playerIds.filter((id) => !captains.has(id));
}
