import { describe, expect, it } from "vitest";
import { buildBoard } from "./board";
import { buildPickOrder, initialLockedPicks, type SeasonSetup } from "./draft";

/** 3 teams × 3 rounds; captains in rounds 1, 2, 3; A's partner in round 2 */
function setup(): SeasonSetup {
  return {
    settings: {
      teamCount: 3,
      rounds: 3,
      format: "snake",
      reverseFinalRound: true,
      captainOnTeam: true,
      countMode: "exact",
      positionsEnabled: false,
    },
    teams: [
      { id: "A", captainPlayerId: "ca", captainRound: 1, draftSlot: 2, packageDeals: [{ playerId: "pa", round: 2 }] },
      { id: "B", captainPlayerId: "cb", captainRound: 2, draftSlot: 1, packageDeals: [] },
      { id: "C", captainPlayerId: "cc", captainRound: 3, draftSlot: 3, packageDeals: [] },
    ],
    playerIds: ["ca", "cb", "cc", "pa", "x1", "x2", "x3", "x4", "x5"],
    playerPositions: {},
    positionLimits: {},
  };
}

describe("buildBoard", () => {
  it("lays teams out in draft-slot order with a row per round", () => {
    const s = setup();
    const board = buildBoard(s, initialLockedPicks(buildPickOrder(s)));
    expect(board.teamOrder).toEqual(["B", "A", "C"]);
    expect(board.grid).toHaveLength(3);
    // Round 2 snakes back, so C picks first in it, but the column stays C's
    expect(board.grid[1].map((c) => [c.teamId, c.overall])).toEqual([
      ["B", 6],
      ["A", 5],
      ["C", 4],
    ]);
  });

  it("marks captains ★ and package deals 🔗, and counts only real picks", () => {
    const s = setup();
    const board = buildBoard(s, initialLockedPicks(buildPickOrder(s)));
    const cell = (team: string, round: number) => board.grid[round - 1][board.teamOrder.indexOf(team)];
    expect(cell("A", 1)).toMatchObject({ playerId: "ca", marker: "captain" });
    expect(cell("A", 2)).toMatchObject({ playerId: "pa", marker: "deal" });
    expect(cell("B", 1)).toMatchObject({ playerId: null, marker: null });
    expect(board.total).toBe(5);
    expect(board.made).toBe(0);
  });

  it("puts the first open pick on the clock and lists recent picks newest first", () => {
    const s = setup();
    const picks = [...initialLockedPicks(buildPickOrder(s)), { overall: 1, round: 1, teamId: "B", playerId: "x1" }];
    const board = buildBoard(s, picks);
    expect(board.onClock).toMatchObject({ teamId: "C", overall: 3 });
    expect(board.made).toBe(1);
    expect(board.recent.map((c) => c.playerId)).toEqual(["x1"]);
  });

  it("orders recent picks by when they were made: a pick placed in a later round counts with the pick that brought it, just after it", () => {
    const s = setup();
    const picks = [
      ...initialLockedPicks(buildPickOrder(s)),
      { overall: 1, round: 1, teamId: "B", playerId: "x1" },
      // Placed right after pick 1 (like a package deal or a forced pick), in a round 2 spot
      { overall: 4, round: 2, teamId: "C", playerId: "x3", dealOf: 1 },
      { overall: 3, round: 1, teamId: "C", playerId: "x2" },
    ];
    const board = buildBoard(s, picks);
    expect(board.recent.map((c) => c.playerId)).toEqual(["x2", "x3", "x1"]);
  });

  it("has no one on the clock when every pick is in", () => {
    const s = setup();
    const order = buildPickOrder(s);
    const picks = [
      ...initialLockedPicks(order),
      ...order
        .filter((o) => !o.lockedPlayerId)
        .map((o, i) => ({ overall: o.overall, round: o.round, teamId: o.teamId, playerId: `x${i + 1}` })),
    ];
    const board = buildBoard(s, picks);
    expect(board.onClock).toBeNull();
    expect(board.made).toBe(board.total);
  });
});
