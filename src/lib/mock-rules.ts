/**
 * The real draft's rules, applied to a mock draft board (Placement: team column + round per player).
 * Positions and roster room are checked by positionProblem in board-edit; this adds the rest:
 * package deals between players stay on one team, and players without a position can't be placed.
 */
import { overallPick, spotKey, type BoardShape, type Placement, type Spot } from "./board-edit";
import { dealGroup, type SeasonSetup } from "./draft";

/** Why this board breaks a draft rule, or null */
export function mockRuleProblem(setup: SeasonSetup, after: Placement, name: (id: string) => string): string | null {
  if (setup.settings.positionsEnabled) {
    const noPos = Object.entries(after).find(([id, s]) => s && !setup.playerPositions[id] && !isLocked(setup, id));
    if (noPos) return `${name(noPos[0])} has no position this season, so they can't be drafted`;
  }
  for (const [a, b] of setup.links ?? []) {
    const sa = after[a];
    const sb = after[b];
    if (sa && sb && sa.team !== sb.team) return `${name(a)} and ${name(b)} are a package deal: they go on the same team`;
  }
  return null;
}

/**
 * Package-deal partners follow a moved player: sent to Undrafted together, or placed on the same
 * team (in that team's earliest open spots, in pick order) when one of them goes onto the board.
 * Returns null when the team has no room for them.
 */
export function withPartners(setup: SeasonSetup, shape: BoardShape, before: Placement, after: Placement): Placement | null {
  const next = { ...after };
  const moved = Object.keys(after).filter((id) => key(after[id]) !== key(before[id]));
  for (const id of moved) {
    const partners = dealGroup(setup, id).filter((p) => p in next);
    if (!partners.length) continue;
    const spot = next[id];
    if (!spot) {
      for (const p of partners) next[p] = null;
      continue;
    }
    const taken = new Set(
      Object.values(next)
        .filter(Boolean)
        .map((s) => spotKey(s!)),
    );
    const open = Array.from({ length: shape.rounds }, (_, r) => ({ team: spot.team, round: r + 1 }))
      .filter((s) => !taken.has(spotKey(s)))
      .sort((a, b) => overallPick(shape, a) - overallPick(shape, b));
    for (const p of partners) {
      if (next[p]?.team === spot.team) continue;
      const free = open.shift();
      if (!free) return null;
      next[p] = free;
    }
  }
  return next;
}

const key = (s: Spot | null | undefined) => (s ? spotKey(s) : "");
const isLocked = (setup: SeasonSetup, id: string) =>
  setup.teams.some((t) => t.captainPlayerId === id || t.packageDeals.some((d) => d.playerId === id));
