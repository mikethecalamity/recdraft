import { lockedPlayers } from "./order";
import { positionCounts, quotaPositions } from "./rules";
import type { Id, Result, SeasonSetup } from "./types";

/** Current rosters: teamId → playerIds (after earlier trades). */
export type Rosters = Record<Id, Id[]>;

/**
 * N-for-N trade between two teams. Captains and package-deal players can't be
 * traded, and both rosters must still meet the exact position counts afterwards.
 */
export function validateTrade(
  setup: SeasonSetup,
  rosters: Rosters,
  fromTeamId: Id,
  toTeamId: Id,
  give: Id[],
  receive: Id[],
): Result {
  if (fromTeamId === toTeamId) return fail("Pick a different team to trade with");
  if (give.length === 0) return fail("Choose at least one player to trade");
  if (give.length !== receive.length) return fail("Both sides must trade the same number of players");
  if (new Set([...give, ...receive]).size !== give.length + receive.length) return fail("A player is listed twice");

  const from = rosters[fromTeamId] ?? [];
  const to = rosters[toTeamId] ?? [];
  if (!give.every((id) => from.includes(id))) return fail("You can only trade players on your team");
  if (!receive.every((id) => to.includes(id))) return fail("You can only ask for players on their team");

  const locked = new Set(lockedPlayers(setup).map((l) => l.playerId));
  if ([...give, ...receive].some((id) => locked.has(id))) {
    return fail("Captains and package-deal players can't be traded");
  }

  if (setup.settings.positionsEnabled) {
    const newFrom = [...from.filter((id) => !give.includes(id)), ...receive];
    const newTo = [...to.filter((id) => !receive.includes(id)), ...give];
    for (const roster of [newFrom, newTo]) {
      const counts = positionCounts(setup, roster);
      for (const [pos, limit] of quotaPositions(setup)) {
        if ((counts[pos] ?? 0) !== limit) return fail("This trade would break a team's position counts");
      }
    }
  }
  return { ok: true };
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}
