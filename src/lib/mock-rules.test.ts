import { describe, expect, it } from "vitest";
import type { BoardShape } from "./board-edit";
import type { SeasonSetup } from "./draft";
import { mockRuleProblem, withPartners } from "./mock-rules";

const setup = (over: Partial<SeasonSetup> = {}): SeasonSetup => ({
  settings: {
    teamCount: 2,
    rounds: 3,
    format: "snake",
    reverseFinalRound: false,
    captainOnTeam: false,
    countMode: "exact",
    positionsEnabled: false,
  },
  teams: [
    { id: "t1", captainPlayerId: "c1", captainRound: null, draftSlot: 1, packageDeals: [] },
    { id: "t2", captainPlayerId: "c2", captainRound: null, draftSlot: 2, packageDeals: [] },
  ],
  playerIds: ["a", "b", "c", "d", "e", "f"],
  playerPositions: {},
  positionLimits: {},
  links: [["a", "b"]],
  ...over,
});
const shape: BoardShape = { teamCount: 2, rounds: 3, format: "snake", reverseFinalRound: false };
const name = (id: string) => id.toUpperCase();
const empty = { a: null, b: null, c: null, d: null, e: null, f: null };

describe("mock draft rules", () => {
  it("keeps package deals on one team", () => {
    expect(mockRuleProblem(setup(), { ...empty, a: { team: 0, round: 1 }, b: { team: 1, round: 1 } }, name)).toMatch(/package deal/);
    expect(mockRuleProblem(setup(), { ...empty, a: { team: 0, round: 1 }, b: { team: 0, round: 2 } }, name)).toBeNull();
  });
  it("brings partners along onto the team, earliest open spot first", () => {
    const next = withPartners(setup(), shape, empty, { ...empty, a: { team: 0, round: 1 } });
    // Team 1's next pick in a snake: round 2 (pick 4)
    expect(next?.b).toEqual({ team: 0, round: 2 });
  });
  it("sends partners to Undrafted together", () => {
    const placed = { ...empty, a: { team: 0, round: 1 }, b: { team: 0, round: 2 } };
    expect(withPartners(setup(), shape, placed, { ...placed, a: null })?.b).toBeNull();
  });
  it("says when there's no room for the partner", () => {
    const full = { ...empty, c: { team: 0, round: 2 }, d: { team: 0, round: 3 } };
    expect(withPartners(setup(), shape, full, { ...full, a: { team: 0, round: 1 } })).toBeNull();
  });
  it("blocks players without a position when positions are on", () => {
    const s = setup({ settings: { ...setup().settings, positionsEnabled: true }, playerPositions: { a: "p1" }, links: [] });
    expect(mockRuleProblem(s, { ...empty, c: { team: 0, round: 1 } }, name)).toMatch(/no position/);
    expect(mockRuleProblem(s, { ...empty, a: { team: 0, round: 1 } }, name)).toBeNull();
  });
});
