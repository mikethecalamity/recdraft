import { buildPickOrder, currentSlot, lockedPlayers, type Id, type Pick, type SeasonSetup } from "./draft";

export type Marker = "captain" | "deal" | null;

export interface BoardCell {
  overall: number;
  round: number;
  pickInRound: number;
  teamId: Id;
  playerId: Id | null;
  /** ★ captain or 🔗 package deal, filled in automatically */
  marker: Marker;
  onClock: boolean;
  /** On its way to the server (the board shows it right away, faded) */
  pending?: boolean;
}

export interface Board {
  /** Team ids left to right, in draft-slot order */
  teamOrder: Id[];
  rounds: number;
  /** Row per round, column per team (same order as teamOrder) */
  grid: BoardCell[][];
  onClock: BoardCell | null;
  /** Picks made, not counting captains/package deals */
  made: number;
  /** Picks to be made, not counting captains/package deals */
  total: number;
  /** Most recent picks first (not counting captains/package deals) */
  recent: BoardCell[];
}

/**
 * Lays out a started draft as a grid: teams across in draft order, rounds
 * down. Each cell knows its overall pick number, who was picked, and whether
 * it's a captain or package-deal spot. Needs every team to have a draft slot.
 */
export function buildBoard(setup: SeasonSetup, picks: Pick[]): Board {
  const order = buildPickOrder(setup);
  const byOverall = new Map(picks.map((p) => [p.overall, p]));
  const madeAt = (c: { overall: number }) => byOverall.get(c.overall)?.dealOf ?? c.overall;
  const clock = currentSlot(order, picks);
  const captains = new Set(setup.teams.map((t) => t.captainPlayerId));
  const lockedSlots = new Set(lockedPlayers(setup).map((l) => `${l.teamId}:${l.round}`));
  const teamOrder = [...setup.teams].sort((a, b) => (a.draftSlot ?? 0) - (b.draftSlot ?? 0)).map((t) => t.id);

  const cells = order.map<BoardCell>((slot) => {
    const playerId = slot.lockedPlayerId ?? byOverall.get(slot.overall)?.playerId ?? null;
    const isLocked = lockedSlots.has(`${slot.teamId}:${slot.round}`);
    return {
      overall: slot.overall,
      round: slot.round,
      pickInRound: slot.pickInRound,
      teamId: slot.teamId,
      playerId,
      marker: isLocked && playerId ? (captains.has(playerId) ? "captain" : "deal") : null,
      onClock: clock?.overall === slot.overall,
    };
  });

  const grid = Array.from({ length: setup.settings.rounds }, (_, r) =>
    teamOrder.map((teamId) => cells.find((c) => c.round === r + 1 && c.teamId === teamId)!),
  );
  const open = cells.filter((c) => !c.marker);
  const made = open.filter((c) => c.playerId);

  return {
    teamOrder,
    rounds: setup.settings.rounds,
    grid,
    onClock: cells.find((c) => c.onClock) ?? null,
    made: made.length,
    total: open.length,
    // Newest first, by when they were made: a package-deal partner (or a forced pick) placed in a later round
    // was made right after the pick that brought it, not when the draft reaches its spot
    // Picks made together (a pick, then the only-valid-choice picks or partners it brought) count from the last of them
    recent: [...made].sort((a, b) => madeAt(b) - madeAt(a) || b.overall - a.overall),
  };
}
