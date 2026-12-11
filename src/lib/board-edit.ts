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

/**
 * Why a move would break a team's position counts, or null if it's fine. Checks
 * the teams the move touches: no position over its count (0 = any number), and
 * enough open spots left to still reach every count.
 */
export function positionProblem(
  before: Placement,
  after: Placement,
  positionOf: (playerId: string) => string | undefined,
  limits: Record<string, number>,
  rounds: number,
  teamNames: string[],
): string | null {
  const quotas = Object.entries(limits).filter(([, n]) => n > 0);
  if (!quotas.length) return null;
  const touched = new Set<number>();
  for (const id of Object.keys(after)) {
    const a = after[id];
    const b = before[id];
    if ((a ? spotKey(a) : "") === (b ? spotKey(b) : "")) continue;
    if (a) touched.add(a.team);
    if (b) touched.add(b.team);
  }
  for (const team of touched) {
    const members = Object.entries(after)
      .filter(([, s]) => s?.team === team)
      .map(([id]) => id);
    const counts: Record<string, number> = {};
    for (const id of members) {
      const p = positionOf(id);
      if (p) counts[p] = (counts[p] ?? 0) + 1;
    }
    const over = quotas.find(([p, n]) => (counts[p] ?? 0) > n);
    if (over) return `${teamNames[team]} already has ${over[1]} ${over[0]}${over[1] === 1 ? "" : "s"}`;
    const needed = quotas.reduce((sum, [p, n]) => sum + Math.max(0, n - (counts[p] ?? 0)), 0);
    if (needed > rounds - members.length) {
      const short = quotas.filter(([p, n]) => (counts[p] ?? 0) < n).map(([p, n]) => `${n - (counts[p] ?? 0)} more ${p}`);
      return `${teamNames[team]} still needs ${short.join(" and ")}, so that spot has to go to them`;
    }
  }
  return null;
}
