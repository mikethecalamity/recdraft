import type { Id, Pick, SeasonSetup, Slot, TeamSetup } from "./types";

/** Player locked into a team at a given round (captain or package deal). */
export function lockedPlayers(setup: SeasonSetup): { teamId: Id; playerId: Id; round: number }[] {
  const locked: { teamId: Id; playerId: Id; round: number }[] = [];
  for (const team of setup.teams) {
    if (setup.settings.captainOnTeam && team.captainRound != null) {
      locked.push({ teamId: team.id, playerId: team.captainPlayerId, round: team.captainRound });
    }
    for (const deal of team.packageDeals) {
      if (deal.round != null) locked.push({ teamId: team.id, playerId: deal.playerId, round: deal.round });
    }
  }
  return locked;
}

/** Is a round drafted first-slot-to-last (true) or last-to-first (false)? */
export function roundGoesForward(round: number, setup: SeasonSetup): boolean {
  const { format, rounds, reverseFinalRound } = setup.settings;
  let forward = format === "linear" ? true : round % 2 === 1;
  if (reverseFinalRound && round === rounds) forward = !forward;
  return forward;
}

/** Every slot of the board, in pick order. Teams must have draft slots. */
export function buildPickOrder(setup: SeasonSetup): Slot[] {
  const ordered = [...setup.teams].sort((a, b) => slotOf(a) - slotOf(b));
  const locked = new Map(lockedPlayers(setup).map((l) => [`${l.teamId}:${l.round}`, l.playerId]));
  const slots: Slot[] = [];
  let overall = 1;

  for (let round = 1; round <= setup.settings.rounds; round++) {
    const teams = roundGoesForward(round, setup) ? ordered : [...ordered].reverse();
    teams.forEach((team, i) => {
      slots.push({
        overall: overall++,
        round,
        pickInRound: i + 1,
        teamId: team.id,
        lockedPlayerId: locked.get(`${team.id}:${round}`) ?? null,
      });
    });
  }
  return slots;
}

function slotOf(team: TeamSetup): number {
  if (team.draftSlot == null) throw new Error(`Team ${team.id} has no draft slot yet`);
  return team.draftSlot;
}

/** Picks to insert when the draft starts: captains and package deals. */
export function initialLockedPicks(order: Slot[]): Pick[] {
  return order
    .filter((s) => s.lockedPlayerId != null)
    .map((s) => ({ overall: s.overall, round: s.round, teamId: s.teamId, playerId: s.lockedPlayerId! }));
}

/** The slot that's on the clock, or null when the draft is complete. */
export function currentSlot(order: Slot[], picks: Pick[]): Slot | null {
  const made = new Set(picks.map((p) => p.overall));
  return order.find((s) => s.lockedPlayerId == null && !made.has(s.overall)) ?? null;
}

/** Random draft slots (shuffle mode). Pass rng for tests. */
export function shuffleDraftSlots(teamIds: Id[], rng: () => number = Math.random): Record<Id, number> {
  const ids = [...teamIds];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return Object.fromEntries(ids.map((id, i) => [id, i + 1]));
}

/** Is the team's roster full? (Its last open slot has been picked.) */
export function isTeamComplete(order: Slot[], picks: Pick[], teamId: Id): boolean {
  const made = new Set(picks.map((p) => p.overall));
  return order.filter((s) => s.teamId === teamId).every((s) => s.lockedPlayerId != null || made.has(s.overall));
}

/** Picks a team is allowed in the draft order (1-based, inclusive). Missing ends mean "any". */
export interface PickRange {
  min?: number | null;
  max?: number | null;
}

const bounds = (r: PickRange | undefined, n: number): [number, number] => [Math.max(1, r?.min ?? 1), Math.min(n, r?.max ?? n)];

/**
 * A random draft order where each team lands inside its pick range, or null if the ranges
 * can't all be met at once. Fills the most limited teams first, backing up when stuck.
 */
export function shuffleDraftSlotsWithin(
  teamIds: Id[],
  ranges: Record<Id, PickRange | undefined>,
  rng: () => number = Math.random,
): Record<Id, number> | null {
  const n = teamIds.length;
  const allowed = new Map(
    teamIds.map((id) => {
      const [lo, hi] = bounds(ranges[id], n);
      const slots: number[] = [];
      for (let s = lo; s <= hi; s++) slots.push(s);
      // Random order of tries, so the result is shuffled
      for (let i = slots.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [slots[i], slots[j]] = [slots[j], slots[i]];
      }
      return [id, slots];
    }),
  );
  const order = [...teamIds].sort((a, b) => allowed.get(a)!.length - allowed.get(b)!.length || rng() - 0.5);
  const taken = new Set<number>();
  const result: Record<Id, number> = {};
  const place = (i: number): boolean => {
    if (i === order.length) return true;
    const id = order[i];
    for (const s of allowed.get(id)!) {
      if (taken.has(s)) continue;
      taken.add(s);
      result[id] = s;
      if (place(i + 1)) return true;
      taken.delete(s);
    }
    return false;
  };
  return place(0) ? result : null;
}

/** Why a draft order breaks the pick ranges ("Team Joe must pick 1–4"), or null if it's fine. */
export function pickRangeProblem(
  slots: Record<Id, number>,
  ranges: Record<Id, PickRange | undefined>,
  n: number,
  nameOf: (id: Id) => string,
) {
  for (const [id, slot] of Object.entries(slots)) {
    const [lo, hi] = bounds(ranges[id], n);
    if (slot < lo || slot > hi) return `${nameOf(id)} must pick ${lo === hi ? `#${lo}` : `${lo}–${hi}`}.`;
  }
  return null;
}
