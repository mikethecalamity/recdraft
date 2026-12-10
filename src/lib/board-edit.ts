/**
 * Moving players around a draft board by hand (past-season import review, and
 * later mock drafts). Pure functions so the rules are testable.
 */

/** A board spot: team column (0-based, in draft order) and round (1-based). */
export interface Spot {
  team: number;
  round: number;
}

/** Where each player is: a spot, or null for the Undrafted tray. */
export type Placement = Record<string, Spot | null>;

export interface BoardShape {
  teamCount: number;
  rounds: number;
  format: "snake" | "linear";
  reverseFinalRound: boolean;
}

/** Overall pick number of a spot, from the draft format. */
export function overallPick(shape: BoardShape, spot: Spot): number {
  let forward = shape.format === "linear" ? true : spot.round % 2 === 1;
  if (shape.reverseFinalRound && spot.round === shape.rounds) forward = !forward;
  const inRound = forward ? spot.team : shape.teamCount - 1 - spot.team;
  return (spot.round - 1) * shape.teamCount + inRound + 1;
}

export const spotKey = (s: Spot) => `${s.team}:${s.round}`;

/** Who's in each spot. */
export function occupants(placement: Placement): Map<string, string> {
  const at = new Map<string, string>();
  for (const [id, spot] of Object.entries(placement)) if (spot) at.set(spotKey(spot), id);
  return at;
}

/**
 * Moves a player to a spot (or to Undrafted with null). Whoever was in that
 * spot swaps into the mover's old place. Locked players (captains) never move,
 * and nobody can be dropped onto them.
 */
export function movePlayer(placement: Placement, playerId: string, to: Spot | null, locked: Set<string> = new Set()): Placement {
  if (locked.has(playerId) || !(playerId in placement)) return placement;
  const from = placement[playerId];
  if (to && from && spotKey(to) === spotKey(from)) return placement;
  if (!to && !from) return placement;
  const next = { ...placement, [playerId]: to };
  if (to) {
    const other = occupants(placement).get(spotKey(to));
    if (other && other !== playerId) {
      if (locked.has(other)) return placement;
      next[other] = from;
    }
  }
  return next;
}
