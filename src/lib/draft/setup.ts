import { lockedPlayers } from "./order";
import { positionCounts, quotaPositions } from "./rules";
import type { Id, SeasonSetup } from "./types";

/** Players actually up for drafting (coach-captains aren't on rosters). */
export function draftPool(setup: SeasonSetup): Id[] {
  if (setup.settings.captainOnTeam) return setup.playerIds;
  const captains = new Set(setup.teams.map((t) => t.captainPlayerId));
  return setup.playerIds.filter((id) => !captains.has(id));
}

/** Teams × rounds: how many players the season needs (exact mode) or at least. */
export function requiredPlayerCount(setup: SeasonSetup): number {
  return setup.settings.teamCount * setup.settings.rounds;
}

/**
 * Everything that must be true before a season's draft can start. Returns a list
 * of human-readable problems (empty = good to go). The season screen shows these
 * and disables Save/Start while any exist.
 */
export function validateSeasonSetup(
  setup: SeasonSetup,
  opts: { starting?: boolean; /** Player and position names by id, for readable messages */ names?: Record<Id, string> } = {},
): string[] {
  const errors: string[] = [];
  const name = (id: Id) => opts.names?.[id] ?? id;
  const { settings, teams } = setup;
  const inSeason = new Set(setup.playerIds);

  const missingCaptains = settings.teamCount - teams.length;
  if (missingCaptains > 0)
    errors.push(`Add ${missingCaptains} more captain${missingCaptains === 1 ? "" : "s"} (${settings.teamCount} teams)`);
  if (missingCaptains < 0) errors.push(`There are ${teams.length} captains but only ${settings.teamCount} teams`);

  // Player count
  const pool = draftPool(setup);
  const required = requiredPlayerCount(setup);
  if (settings.countMode === "exact" && pool.length !== required) {
    errors.push(
      `This season needs exactly ${required} players (${settings.teamCount} teams × ${settings.rounds} rounds); ${pool.length} are checked in`,
    );
  }
  if (settings.countMode === "at_least" && pool.length < required) {
    errors.push(
      `This season needs at least ${required} players (${settings.teamCount} teams × ${settings.rounds} rounds); ${pool.length} are checked in`,
    );
  }

  // Captains and package deals
  const lockedByPlayer = new Map<Id, number>();
  for (const team of teams) {
    const label = `Captain ${name(team.captainPlayerId)}`;
    const rounds: number[] = [];

    if (settings.captainOnTeam) {
      if (!inSeason.has(team.captainPlayerId)) errors.push(`${label} isn't checked into this season`);
      if (team.captainRound == null) errors.push(`${label} needs a locked round`);
      else if (!validRound(team.captainRound, settings.rounds)) errors.push(`${label}'s round is out of range`);
      else rounds.push(team.captainRound);
    }

    for (const deal of team.packageDeals) {
      if (!inSeason.has(deal.playerId)) errors.push(`Package deal player ${name(deal.playerId)} isn't checked into this season`);
      if (teams.some((t) => t.captainPlayerId === deal.playerId)) {
        errors.push(`Package deal player ${name(deal.playerId)} is also a captain`);
      }
      if (!validRound(deal.round, settings.rounds)) errors.push(`Package deal for ${name(deal.playerId)} has a round out of range`);
      else rounds.push(deal.round);
    }

    if (new Set(rounds).size !== rounds.length) {
      errors.push(`${label}'s team has two locked players in the same round`);
    }
  }
  for (const l of lockedPlayers(setup)) {
    if (lockedByPlayer.has(l.playerId)) errors.push(`${name(l.playerId)} is locked to more than one team`);
    lockedByPlayer.set(l.playerId, l.round);
  }

  // Package deals between regular players: captains and players in a captain's deal use the Captains page instead
  const withCaptain = new Set([...teams.map((t) => t.captainPlayerId), ...teams.flatMap((t) => t.packageDeals.map((d) => d.playerId))]);
  for (const [a, b] of setup.links ?? []) {
    if (a > b) continue; // each pair once
    for (const id of [a, b]) {
      if (!inSeason.has(id)) errors.push(`Package deal player ${name(id)} isn't checked into this season`);
      if (withCaptain.has(id)) {
        errors.push(`${name(id)} is in a package deal with ${name(id === a ? b : a)} and also a captain or in a captain's package deal`);
      }
    }
  }

  // Positions
  if (settings.positionsEnabled) {
    // Counted positions must fit in the rounds; if every position is counted they must fill them exactly
    const quotas = quotaPositions(setup);
    const total = quotas.reduce((a, [, n]) => a + n, 0);
    // Every position in use has a count (the old, fully exact setup)
    const allCounted = quotas.length > 0 && pool.every((id) => (setup.positionLimits[setup.playerPositions[id] ?? ""] ?? 0) > 0);
    if (total > settings.rounds) {
      errors.push(`Position counts add up to ${total}, but there are only ${settings.rounds} rounds`);
    } else if (allCounted && total !== settings.rounds) {
      errors.push(`Position counts add up to ${total}, but there are ${settings.rounds} rounds (leave a position blank for "any number")`);
    }
    const missing = pool.filter((id) => !setup.playerPositions[id]);
    if (missing.length) errors.push(`${missing.length} player(s) need a position this season`);

    for (const team of teams) {
      const locked = lockedPlayers(setup)
        .filter((l) => l.teamId === team.id)
        .map((l) => l.playerId);
      const counts = positionCounts(setup, locked);
      for (const [pos, n] of Object.entries(counts)) {
        const limit = setup.positionLimits[pos] ?? 0;
        if (limit > 0 && n > limit) {
          errors.push(`Captain ${name(team.captainPlayerId)}'s locked players are more than the ${name(pos)} limit`);
        }
      }
    }

    // Enough players at each position for every team to fill it
    const poolCounts = positionCounts(setup, pool);
    for (const [pos, limit] of quotas) {
      const needed = limit * settings.teamCount;
      const have = poolCounts[pos] ?? 0;
      // Exact only when every position is counted (otherwise extras can go to any-number positions)
      if (settings.countMode === "exact" && allCounted ? have !== needed : have < needed) {
        errors.push(`${name(pos)}: ${needed} needed across all teams, ${have} checked in`);
      }
    }
  }

  // Draft order (only once starting)
  if (opts.starting) {
    const slots = teams.map((t) => t.draftSlot);
    const expected = teams.map((_, i) => i + 1);
    const sorted = [...slots].sort((a, b) => (a ?? 0) - (b ?? 0));
    if (sorted.some((s, i) => s !== expected[i])) errors.push("Every team needs a unique draft slot");
  }

  return errors;
}

function validRound(round: number, rounds: number): boolean {
  return Number.isInteger(round) && round >= 1 && round <= rounds;
}
