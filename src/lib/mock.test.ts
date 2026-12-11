import { describe, expect, it } from "vitest";
import type { SeasonSetup } from "./draft";
import { fitMock, mockBoard } from "./mock";

const setup: SeasonSetup = {
  settings: {
    format: "snake",
    rounds: 3,
    reverseFinalRound: false,
    captainOnTeam: true,
    countMode: "exact",
    positionsEnabled: false,
    teamCount: 2,
  } as SeasonSetup["settings"],
  teams: [
    { id: "A", captainPlayerId: "ca", captainRound: 1, draftSlot: null, packageDeals: [{ playerId: "da", round: 2 }] },
    { id: "B", captainPlayerId: "cb", captainRound: 1, draftSlot: null, packageDeals: [] },
  ] as SeasonSetup["teams"],
  playerIds: ["ca", "cb", "da", "p1", "p2", "p3"],
  playerPositions: {},
  positionLimits: {},
};

describe("mock drafts", () => {
  it("keeps valid picks and drops ones that no longer fit", () => {
    const fitted = fitMock(setup, {
      order: ["B", "gone"],
      picks: [
        { teamId: "B", round: 2, playerId: "p1" },
        { teamId: "A", round: 2, playerId: "p2" }, // package-deal spot
        { teamId: "A", round: 3, playerId: "zz" }, // not in the season
        { teamId: "A", round: 4, playerId: "p3" }, // no round 4
        { teamId: "A", round: 3, playerId: "p1" }, // p1 already used
        { teamId: "A", round: 3, playerId: "ca" }, // captain
      ],
    });
    expect(fitted.order).toEqual(["B", "A"]);
    expect(fitted.picks).toEqual([{ teamId: "B", round: 2, playerId: "p1" }]);
  });

  it("lays the mock out with captains, deals and picks, nobody on the clock", () => {
    const board = mockBoard(setup, { order: ["B", "A"], picks: [{ teamId: "A", round: 3, playerId: "p2" }] });
    expect(board.teamOrder).toEqual(["B", "A"]);
    expect(board.grid[0].map((c) => c.playerId)).toEqual(["cb", "ca"]);
    expect(board.grid[1][1]).toMatchObject({ playerId: "da", marker: "deal" });
    // Snake: round 3 goes B, A again
    expect(board.grid[2][1]).toMatchObject({ playerId: "p2", overall: 6 });
    expect(board.onClock).toBeNull();
  });
});
