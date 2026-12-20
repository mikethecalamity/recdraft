// The draft board's pure logic (no React), so it can be tested on its own.
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { pickStats } from "../../../lib/pick-stats";

/** Everyone currently on a team: draft picks (after trades), plus the captain. */
export function teamMembers(data: BoardData, teamId: string): string[] {
  const teamOf = new Map<string, string>();
  for (const c of data.board?.grid.flat() ?? []) if (c.playerId) teamOf.set(c.playerId, c.teamId);
  for (const [pid, tid] of Object.entries(data.currentTeam)) teamOf.set(pid, tid);
  const captain = data.teams.find((t) => t.id === teamId)?.captainId;
  const ids = [...teamOf].filter(([, tid]) => tid === teamId).map(([pid]) => pid);
  return captain && !ids.includes(captain) ? [captain, ...ids] : ids;
}

/** Every spot in this team's column is filled. */
export function teamFull(data: BoardData, teamId: string): boolean {
  if (!data.board || data.preview) return false;
  return data.board.grid.every((row) => row.every((c) => c.teamId !== teamId || !!c.playerId));
}

/** "Package deal with Casey Brooks": package deals go with their team's captain. */
export function dealTitle(data: BoardData, teamId: string | undefined): string {
  const captain = data.teams.find((t) => t.id === teamId)?.captainId;
  const name = captain ? data.players[captain]?.name : undefined;
  return name ? `Package deal with ${name}` : "Package deal";
}

/**
 * The board as it will look once a pick that's on its way to the server lands: the player in the
 * on-the-clock cell (pulsing until it's confirmed), off the available list, and the next spot on the clock.
 * `saved`: the server has it (shown as made, no longer pulsing)
 */
export function withPendingPick(data: BoardData, playerId: string, saved = false): BoardData {
  const board = data.board;
  const slot = board?.onClock;
  if (!board || !slot || slot.playerId) return data;
  const filled = { ...slot, playerId, onClock: false, pending: !saved };
  const next = board.grid
    .flat()
    .filter((c) => c.overall > slot.overall && !c.playerId && !c.marker)
    .sort((a, b) => a.overall - b.overall)[0];
  const grid = board.grid.map((row) =>
    row.map((c) => (c.overall === slot.overall ? filled : next && c.overall === next.overall ? { ...c, onClock: true } : c)),
  );
  return {
    ...data,
    board: { ...board, grid, onClock: next ? { ...next, onClock: true } : null, made: board.made + 1, recent: [filled, ...board.recent] },
    currentTeam: { ...data.currentTeam, [playerId]: slot.teamId },
    available: data.available.filter((id) => id !== playerId),
    // Nobody picks again until the server says this one is in
    pickable: [],
  };
}

export const statsOf = (p: BoardPlayer) =>
  pickStats(
    p.history.map((h) => ({ season: h.season, round: h.round, overall: h.overall, wasCaptain: h.wasCaptain, hasPartner: !!h.partner })),
  );
