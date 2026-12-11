import { buildBoard, type Board } from "./board";
import { buildPickOrder, draftPool, lockedPlayers, type Id, type SeasonSetup } from "./draft";

/** A mock-draft pick, stored by spot so the order can change without scrambling picks. */
export interface MockPick {
  teamId: Id;
  round: number;
  playerId: Id;
}

export interface MockDraft {
  /** Team ids, first pick first */
  order: Id[];
  /** Picks besides captains and package deals (they're filled in from the season setup) */
  picks: MockPick[];
}

/**
 * Fits a saved mock to the season as it is now. Setup can change after a mock
 * is saved, so: teams that are gone drop out of the order and new teams go on
 * the end; picks of players no longer in the draft, in rounds that no longer
 * exist, or on captain/package-deal spots are dropped.
 */
export function fitMock(setup: SeasonSetup, mock: MockDraft): MockDraft {
  const teamIds = setup.teams.map((t) => t.id);
  const order = [...new Set(mock.order.filter((id) => teamIds.includes(id))), ...teamIds.filter((id) => !mock.order.includes(id))];
  const locked = lockedPlayers(setup);
  const lockedSpots = new Set(locked.map((l) => `${l.teamId}:${l.round}`));
  const lockedIds = new Set(locked.map((l) => l.playerId));
  const pool = new Set(draftPool(setup).filter((id) => !lockedIds.has(id)));
  const usedSpots = new Set<string>();
  const usedPlayers = new Set<string>();
  const picks = mock.picks.filter((p) => {
    const spot = `${p.teamId}:${p.round}`;
    const ok =
      teamIds.includes(p.teamId) &&
      Number.isInteger(p.round) &&
      p.round >= 1 &&
      p.round <= setup.settings.rounds &&
      !lockedSpots.has(spot) &&
      pool.has(p.playerId) &&
      !usedSpots.has(spot) &&
      !usedPlayers.has(p.playerId);
    if (ok) {
      usedSpots.add(spot);
      usedPlayers.add(p.playerId);
    }
    return ok;
  });
  return { order, picks };
}

/** The season setup with draft slots from a mock's order. */
export function withOrder(setup: SeasonSetup, order: Id[]): SeasonSetup {
  return { ...setup, teams: setup.teams.map((t) => ({ ...t, draftSlot: order.indexOf(t.id) + 1 })) };
}

/** A mock draft laid out like the real board (nobody on the clock). */
export function mockBoard(setup: SeasonSetup, mock: MockDraft): Board {
  const fitted = fitMock(setup, mock);
  const ordered = withOrder(setup, fitted.order);
  const slots = buildPickOrder(ordered);
  const picks = fitted.picks.map((p) => ({
    overall: slots.find((s) => s.teamId === p.teamId && s.round === p.round)!.overall,
    round: p.round,
    teamId: p.teamId,
    playerId: p.playerId,
  }));
  const board = buildBoard(ordered, picks);
  return { ...board, onClock: null, grid: board.grid.map((row) => row.map((c) => ({ ...c, onClock: false }))) };
}
