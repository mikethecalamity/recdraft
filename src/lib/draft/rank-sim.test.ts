import { describe, expect, it } from "vitest";
import { buildPickOrder, currentSlot, expectedPicks, initialLockedPicks, positionCounts, rankPick, simulateByRank, teamRoster } from ".";
import type { SeasonSetup } from ".";

const H = "hitter";
const S = "setter";

/** 4 teams × 7 rounds, exactly 5 hitters + 2 setters each; t1's captain has a setter partner locked to round 6 */
function volleyball(links: [string, string][] = []): SeasonSetup {
  const positions: Record<string, string> = { c1: H, c2: S, c3: H, c4: H, p1: S };
  for (let i = 1; i <= 17; i++) positions[`h${i}`] = H;
  for (let i = 1; i <= 6; i++) positions[`s${i}`] = S;
  return {
    settings: {
      teamCount: 4,
      rounds: 7,
      format: "snake",
      reverseFinalRound: false,
      captainOnTeam: true,
      countMode: "exact",
      positionsEnabled: true,
    },
    teams: [
      { id: "t1", captainPlayerId: "c1", captainRound: 1, draftSlot: 1, packageDeals: [{ playerId: "p1", round: 6 }] },
      { id: "t2", captainPlayerId: "c2", captainRound: 1, draftSlot: 2, packageDeals: [] },
      { id: "t3", captainPlayerId: "c3", captainRound: 2, draftSlot: 3, packageDeals: [] },
      { id: "t4", captainPlayerId: "c4", captainRound: 3, draftSlot: 4, packageDeals: [] },
    ],
    playerIds: Object.keys(positions),
    playerPositions: positions,
    positionLimits: { [H]: 5, [S]: 2 },
    links,
  };
}

const setters = ["s1", "s2", "s3", "s4", "s5", "s6"];
const hitters = Array.from({ length: 17 }, (_, i) => `h${i + 1}`);

describe("draft by rank", () => {
  it("plays out the whole draft legally: every team ends with 5 hitters and 2 setters", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const start = initialLockedPicks(order);
    const sim = simulateByRank(setup, order, start, [...setters, ...hitters]);
    const all = [...start, ...sim];
    expect(currentSlot(order, all)).toBeNull();
    for (const t of setup.teams) {
      expect(positionCounts(setup, teamRoster(setup, all, t.id))).toMatchObject({ [H]: 5, [S]: 2 });
    }
  });

  it("skips players a team can't use: a team with both its setters takes the best hitter instead", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    // t1 has p1 (a setter) locked in; one more setter and it's full at setter
    const slot = order.find((o) => o.teamId === "t1" && !o.lockedPlayerId)!;
    const picks = [...initialLockedPicks(order), { overall: slot.overall, round: slot.round, teamId: "t1", playerId: "s1" }];
    const roster = teamRoster(setup, picks, "t1");
    expect(roster).toContain("s1");
    expect(rankPick(setup, picks, "t1", ["s2", "h5", "h1"])).toBe("h5");
  });

  it("stops when a given team is on the clock", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const start = initialLockedPicks(order);
    const sim = simulateByRank(setup, order, start, [...hitters, ...setters], (slot) => slot.teamId === "t4");
    const next = currentSlot(order, [...start, ...sim]);
    expect(next?.teamId).toBe("t4");
    expect(sim.every((p) => p.teamId !== "t4")).toBe(true);
  });

  it("places package-deal partners in the team's next open spots", () => {
    const setup = volleyball([["h1", "h2"]]);
    const order = buildPickOrder(setup);
    const start = initialLockedPicks(order);
    const sim = simulateByRank(setup, order, start, [...hitters, ...setters]);
    const h1 = sim.find((p) => p.playerId === "h1")!;
    const h2 = sim.find((p) => p.playerId === "h2")!;
    expect(h2.teamId).toBe(h1.teamId);
    expect(h2.dealOf).toBe(h1.overall);
  });

  it("lists a team's expected players at each of its remaining picks", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const start = initialLockedPicks(order);
    const mine = expectedPicks(setup, order, start, [...setters, ...hitters], "t3");
    const open = order.filter((s) => s.teamId === "t3" && !s.lockedPlayerId);
    expect(mine.map((p) => p.overall)).toEqual(open.map((s) => s.overall));
    expect(new Set(mine.map((p) => p.playerId)).size).toBe(mine.length);
  });
});
