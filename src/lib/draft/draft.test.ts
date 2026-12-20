import { describe, expect, it } from "vitest";
import {
  availablePlayers,
  buildPickOrder,
  canTeamTake,
  dealGroup,
  dealGroupProblem,
  forcedPicks,
  openRounds,
  currentSlot,
  defaultTeamName,
  defaultTeamNames,
  initialLockedPicks,
  isTeamComplete,
  lastUndoablePick,
  positionCounts,
  shuffleDraftSlots,
  slugify,
  smsGroupLink,
  stalePick,
  teamRoster,
  uniqueSlug,
  validatePick,
  validatePickChange,
  validateSeasonSetup,
  validateTrade,
  type Pick,
  type SeasonSetup,
} from "./index";

const H = "hitter";
const S = "setter";

/** Seeded RNG so "random" tests are repeatable. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

/**
 * 4 teams × 7 rounds, exact counts of 5 hitters + 2 setters (the volleyball league).
 * Captains: c1 (H, round 1), c2 (S, round 1), c3 (H, round 2), c4 (H, round 3).
 * Package deal: c1's partner p1 (S) locked to round 6.
 */
function volleyball(overrides: Partial<SeasonSetup["settings"]> = {}): SeasonSetup {
  const positions: Record<string, string> = { c1: H, c2: S, c3: H, c4: H, p1: S };
  // Pool needs 20 hitters and 8 setters in total
  for (let i = 1; i <= 17; i++) positions[`h${i}`] = H; // + c1, c3, c4 = 20 hitters
  for (let i = 1; i <= 6; i++) positions[`s${i}`] = S; // + c2, p1 = 8 setters
  return {
    settings: {
      teamCount: 4,
      rounds: 7,
      format: "snake",
      reverseFinalRound: false,
      captainOnTeam: true,
      countMode: "exact",
      positionsEnabled: true,
      ...overrides,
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
  };
}

function teamsInRound(setup: SeasonSetup, round: number) {
  return buildPickOrder(setup)
    .filter((s) => s.round === round)
    .map((s) => s.teamId);
}

describe("pick order", () => {
  it("snakes: odd rounds forward, even rounds backward", () => {
    const setup = volleyball();
    expect(teamsInRound(setup, 1)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(teamsInRound(setup, 2)).toEqual(["t4", "t3", "t2", "t1"]);
    expect(teamsInRound(setup, 7)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("reverse final round gives the #1 pick the last pick of round 7", () => {
    const setup = volleyball({ reverseFinalRound: true });
    expect(teamsInRound(setup, 6)).toEqual(["t4", "t3", "t2", "t1"]);
    expect(teamsInRound(setup, 7)).toEqual(["t4", "t3", "t2", "t1"]);
  });

  it("linear keeps the same order, and can still reverse the final round", () => {
    const setup = volleyball({ format: "linear", reverseFinalRound: true });
    expect(teamsInRound(setup, 2)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(teamsInRound(setup, 7)).toEqual(["t4", "t3", "t2", "t1"]);
  });

  it("numbers picks overall and in-round", () => {
    const order = buildPickOrder(volleyball());
    expect(order).toHaveLength(28);
    expect(order[5]).toMatchObject({ overall: 6, round: 2, pickInRound: 2, teamId: "t3" });
  });

  it("fills captains and package deals into their locked rounds", () => {
    const order = buildPickOrder(volleyball());
    const locked = initialLockedPicks(order);
    expect(locked.map((p) => [p.teamId, p.round, p.playerId])).toEqual([
      ["t1", 1, "c1"],
      ["t2", 1, "c2"],
      ["t3", 2, "c3"],
      ["t4", 3, "c4"],
      ["t1", 6, "p1"],
    ]);
  });

  it("puts the first open slot on the clock, skipping locked ones", () => {
    const order = buildPickOrder(volleyball());
    const picks = initialLockedPicks(order);
    expect(currentSlot(order, picks)).toMatchObject({ overall: 3, teamId: "t3" });
  });

  it("turns down a tap for a pick someone else just made, instead of sliding it onto the next pick", () => {
    const order = buildPickOrder(volleyball());
    const picks = initialLockedPicks(order);
    // Both screens show pick #3 on the clock
    expect(stalePick(3, currentSlot(order, picks))).toBe(false);
    // The first tap lands; the second tap still says #3, but #4 is now on the clock for another team
    picks.push({ overall: 3, round: 1, teamId: "t3", playerId: "h1" });
    const next = currentSlot(order, picks)!;
    expect(next.overall).toBeGreaterThan(3);
    expect(stalePick(3, next)).toBe(true);
    // Draft over: an old tap is stale too
    expect(stalePick(3, null)).toBe(true);
    // A tap that doesn't say which pick it was for is refused too
    expect(stalePick(undefined, next)).toBe(true);
    expect(stalePick(null, next)).toBe(true);
  });

  it("without captains on teams, nothing is locked except package deals", () => {
    const setup = volleyball({ captainOnTeam: false });
    expect(initialLockedPicks(buildPickOrder(setup)).map((p) => p.playerId)).toEqual(["p1"]);
  });

  it("shuffles into a full set of unique slots, repeatably with a seed", () => {
    const a = shuffleDraftSlots(["t1", "t2", "t3", "t4"], rng(7));
    const b = shuffleDraftSlots(["t1", "t2", "t3", "t4"], rng(7));
    expect(a).toEqual(b);
    expect(Object.values(a).sort()).toEqual([1, 2, 3, 4]);
  });
});

describe("position rules", () => {
  it("only lets a team pick its turn", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const picks = initialLockedPicks(order);
    expect(validatePick(setup, order, picks, "t4", "h1")).toMatchObject({ ok: false, error: "It isn't this team's turn" });
    expect(validatePick(setup, order, picks, "t3", "h1").ok).toBe(true);
  });

  it("blocks drafted players and players not in the season", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const picks = initialLockedPicks(order);
    expect(validatePick(setup, order, picks, "t3", "c1").ok).toBe(false);
    expect(validatePick(setup, order, picks, "t3", "nobody").ok).toBe(false);
  });

  it("counts a locked partner ahead of time: setters are full once one more is drafted", () => {
    const setup = volleyball();
    // t1 has captain c1 (H) and partner p1 (S, round 6) → can take only 1 more setter
    const picks: Pick[] = [{ overall: 8, round: 2, teamId: "t1", playerId: "s1" }];
    expect(availablePlayers(setup, picks, "t1").some((id) => setup.playerPositions[id] === S)).toBe(false);
  });

  it("forces a setter in the last open pick when the team still needs one", () => {
    const setup = volleyball();
    // t3: captain c3 (H) + 4 more hitters → hitters full, still needs 2 setters
    const picks: Pick[] = ["h1", "h2", "h3", "h4"].map((id, i) => ({ overall: 100 + i, round: 3 + i, teamId: "t3", playerId: id }));
    const avail = availablePlayers(setup, picks, "t3");
    expect(avail.length).toBeGreaterThan(0);
    expect(avail.every((id) => setup.playerPositions[id] === S)).toBe(true);
  });

  it("ignores positions when they're turned off", () => {
    const setup = volleyball({ positionsEnabled: false });
    const picks: Pick[] = ["s1", "s2", "s3"].map((id, i) => ({ overall: 100 + i, round: 2 + i, teamId: "t3", playerId: id }));
    expect(availablePlayers(setup, picks, "t3")).toContain("s4");
  });

  it("a full random draft always finishes with exact position counts", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const random = rng(seed);
      const setup = volleyball({ reverseFinalRound: seed % 2 === 0 });
      const order = buildPickOrder(setup);
      const picks = initialLockedPicks(order);
      let slot = currentSlot(order, picks);
      while (slot) {
        const options = availablePlayers(setup, picks, slot.teamId);
        expect(options.length).toBeGreaterThan(0); // never a dead end
        const playerId = options[Math.floor(random() * options.length)];
        expect(validatePick(setup, order, picks, slot.teamId, playerId).ok).toBe(true);
        picks.push({ overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId });
        slot = currentSlot(order, picks);
      }
      for (const team of setup.teams) {
        const roster = teamRoster(setup, picks, team.id);
        expect(roster).toHaveLength(7);
        expect(positionCounts(setup, roster)).toEqual({ [H]: 5, [S]: 2 });
        expect(isTeamComplete(order, picks, team.id)).toBe(true);
      }
    }
  });
});

describe("admin edits", () => {
  it("undo removes the latest pick but never a locked one", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const picks = initialLockedPicks(order);
    expect(lastUndoablePick(order, picks)).toBeNull();
    picks.push({ overall: 3, round: 1, teamId: "t3", playerId: "h1" });
    expect(lastUndoablePick(order, picks)?.playerId).toBe("h1");
  });

  it("changing a pick still obeys position limits", () => {
    const setup = volleyball();
    const picks: Pick[] = [
      ...initialLockedPicks(buildPickOrder(setup)),
      { overall: 8, round: 2, teamId: "t1", playerId: "h1" },
      { overall: 9, round: 3, teamId: "t1", playerId: "s1" },
    ];
    // t1 already has p1 + s1 as setters, so h1 can't become another setter
    expect(validatePickChange(setup, picks, 8, "s2").ok).toBe(false);
    expect(validatePickChange(setup, picks, 8, "h2").ok).toBe(true);
    // Locked picks are changed in season settings, not here
    expect(validatePickChange(setup, picks, 1, "h2").ok).toBe(false);
  });
});

describe("package deals between regular players", () => {
  const linked = (pairs: [string, string][]) => {
    const setup = volleyball();
    setup.links = pairs.flatMap(([a, b]) => [
      [a, b],
      [b, a],
    ]) as [string, string][];
    return setup;
  };

  it("brings the whole chain along", () => {
    const setup = linked([
      ["s1", "s2"],
      ["s2", "s3"],
    ]);
    expect(dealGroup(setup, "s1").sort()).toEqual(["s2", "s3"]);
    expect(dealGroup(setup, "s3").sort()).toEqual(["s1", "s2"]);
    expect(dealGroup(setup, "h1")).toEqual([]);
  });

  it("blocks a pick when the team has no room for the partner", () => {
    // t2's captain is a setter: room for one more setter, not two
    const setup = linked([["s1", "s2"]]);
    expect(canTeamTake(setup, [], "t2", "s1")).toEqual({
      ok: false,
      error: "They're in a package deal, and this team doesn't have room for their partner too",
    });
    // t3 (hitter captain) has room for both setters
    expect(canTeamTake(setup, [], "t3", "s1").ok).toBe(true);
    // Two hitters fit on t2
    expect(canTeamTake(linked([["h1", "h2"]]), [], "t2", "h1").ok).toBe(true);
  });

  it("blocks a pick when the team's roster can't fit the partner", () => {
    const setup = volleyball({ positionsEnabled: false });
    setup.links = [
      ["h1", "h2"],
      ["h2", "h1"],
    ];
    // t2: captain + 5 picks = 6 of 7 spots, so h1 fits but not h1 + h2
    const picks: Pick[] = ["h3", "h4", "h5", "h6", "h7"].map((playerId, i) => ({ overall: 100 + i, round: 2 + i, teamId: "t2", playerId }));
    expect(canTeamTake(setup, picks, "t2", "h8").ok).toBe(true);
    expect(canTeamTake(setup, picks, "t2", "h1").ok).toBe(false);
  });

  it("undo skips partners placed for a pick; open rounds skip picked and locked spots", () => {
    const setup = volleyball();
    const order = buildPickOrder(setup);
    const picks: Pick[] = [
      ...initialLockedPicks(order),
      { overall: 5, round: 2, teamId: "t4", playerId: "h1" },
      { overall: 28, round: 7, teamId: "t4", playerId: "h2", dealOf: 5 },
    ];
    expect(lastUndoablePick(order, picks)?.overall).toBe(5);
    // t4: captain in round 3, h1 in round 2, h2 in round 7
    expect(openRounds(order, picks, "t4")).toEqual([1, 4, 5, 6]);
  });
});

describe("auto-fill when there's only one possible pick", () => {
  /** 2 teams; captains (hitters) in round 1 of their own team */
  function tiny(
    rounds: number,
    positions: Record<string, string>,
    limits: Record<string, number>,
    links: [string, string][] = [],
  ): SeasonSetup {
    return {
      settings: {
        teamCount: 2,
        rounds,
        format: "snake",
        reverseFinalRound: false,
        captainOnTeam: true,
        countMode: "exact",
        positionsEnabled: Object.keys(limits).length > 0,
      },
      teams: [
        { id: "t1", captainPlayerId: "c1", captainRound: 1, draftSlot: 1, packageDeals: [] },
        { id: "t2", captainPlayerId: "c2", captainRound: 1, draftSlot: 2, packageDeals: [] },
      ],
      playerIds: Object.keys(positions),
      playerPositions: positions,
      positionLimits: limits,
      links: links.flatMap(([a, b]) => [
        [a, b],
        [b, a],
      ]) as [string, string][],
    };
  }

  it("fills the last setter when it's the only player the team can take", () => {
    const setup = tiny(2, { c1: H, c2: H, s1: S, s2: S }, { [H]: 1, [S]: 1 });
    const order = buildPickOrder(setup);
    const start = initialLockedPicks(order);
    // Round 2 (snake): t2 first, with two setters to choose from: nothing forced
    expect(forcedPicks(setup, order, start)).toEqual([]);
    // t2 takes s1: t1's only option is s2
    const after = [...start, { overall: 3, round: 2, teamId: "t2", playerId: "s1" }];
    expect(forcedPicks(setup, order, after)).toEqual([{ overall: 4, round: 2, teamId: "t1", playerId: "s2" }]);
  });

  it("fills a package deal that only fits one team's open spots exactly", () => {
    const setup = tiny(3, { c1: H, c2: H, a: H, b: H, x: H, y: H }, {}, [["a", "b"]]);
    const order = buildPickOrder(setup);
    // Round 2: t2 picks x first, leaving t2 one spot and t1 two: a + b fit only t1, then y is t2's last
    const picks = [...initialLockedPicks(order), { overall: 3, round: 2, teamId: "t2", playerId: "x" }];
    const forced = forcedPicks(setup, order, picks);
    expect(forced.map((p) => [p.teamId, p.playerId])).toEqual([
      ["t1", "a"],
      ["t1", "b"],
      ["t2", "y"],
    ]);
  });

  it("waits for the team's turn before placing the only player that fits it", () => {
    // Linear, 4 rounds: t1 fills its hitters, leaving s1 as the only setter and t1 the only team that can take one
    const setup = { ...tiny(4, { c1: H, c2: S, s1: S, h1: H, h2: H, h3: H, h4: H, h5: H }, { [H]: 3, [S]: 1 }) };
    setup.settings = { ...setup.settings, format: "linear" as typeof setup.settings.format };
    const order = buildPickOrder(setup);
    const picks = [
      ...initialLockedPicks(order),
      { overall: 3, round: 2, teamId: "t1", playerId: "h1" },
      { overall: 4, round: 2, teamId: "t2", playerId: "h2" },
      { overall: 5, round: 3, teamId: "t1", playerId: "h3" },
    ];
    // t2 is on the clock with a real choice (h4 or h5): s1 isn't placed on t1 yet
    expect(forcedPicks(setup, order, picks)).toEqual([]);
    // Once t2 picks, it's t1's turn: now s1 goes in, and t2's last spot gets the last hitter
    const next = [...picks, { overall: 6, round: 3, teamId: "t2", playerId: "h4" }];
    expect(forcedPicks(setup, order, next).map((p) => [p.overall, p.playerId])).toEqual([
      [7, "s1"],
      [8, "h5"],
    ]);
  });

  it("leaves real choices alone", () => {
    // t1 could take the pair or a single: nothing forced
    const setup = tiny(3, { c1: H, c2: H, a: H, b: H, x: H, y: H }, {}, [["a", "b"]]);
    const order = buildPickOrder(setup);
    expect(forcedPicks(setup, order, initialLockedPicks(order))).toEqual([]);
    // Not every player has to be drafted: the pair could go undrafted
    const loose = { ...setup, settings: { ...setup.settings, countMode: "at_least" as const } };
    const picks = [...initialLockedPicks(order), { overall: 3, round: 2, teamId: "t2", playerId: "x" }];
    expect(forcedPicks(loose, order, picks)).toEqual([]);
  });
});

describe("season setup", () => {
  it("accepts the valid volleyball season", () => {
    expect(validateSeasonSetup(volleyball())).toEqual([]);
  });

  it("needs exactly as many captains as teams", () => {
    const setup = volleyball({ teamCount: 6 });
    expect(validateSeasonSetup(setup)[0]).toBe("Add 2 more captains (6 teams)");
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/exactly 42 players \(6 teams × 7 rounds\)/);
    expect(validateSeasonSetup(volleyball({ teamCount: 3 }))[0]).toBe("There are 4 captains but only 3 teams");
  });

  it("allows more than one package deal per captain, in different rounds", () => {
    const setup = volleyball();
    setup.teams[1].packageDeals.push({ playerId: "h1", round: 3 }, { playerId: "h2", round: 4 });
    expect(validateSeasonSetup(setup)).toEqual([]);
    setup.teams[1].packageDeals[1].round = 3;
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/two locked players in the same round/);
  });

  it("package deals have to fit on one team", () => {
    // Every team has 2 setters: a captain who's a setter can't bring two more
    const setup = volleyball();
    setup.teams[1].packageDeals.push({ playerId: "s1", round: 3 }, { playerId: "s2", round: 4 });
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/Captain c2's package deals: 3 players at one position, but a team only has 2/);
    expect(dealGroupProblem(volleyball(), ["s1", "s2"])).toBeNull();
    expect(dealGroupProblem(volleyball(), ["s1", "s2", "s3"])).toMatch(/3 players at one position/);
    expect(dealGroupProblem(volleyball(), ["h1", "h2", "h3", "h4", "h5", "s1", "s2", "s3"])).toMatch(
      /8 players, but a team only has 7 spots/,
    );
    // A regular chain too
    const chain = volleyball();
    chain.links = [
      ["s1", "s2"],
      ["s2", "s1"],
      ["s2", "s3"],
      ["s3", "s2"],
    ];
    expect(validateSeasonSetup(chain).join(" ")).toMatch(/Package deal s1 \+ s2 \+ s3: 3 players at one position/);
  });

  it("a package deal without a round blocks the draft", () => {
    const setup = volleyball();
    setup.teams[1].packageDeals.push({ playerId: "h1", round: null });
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/Package deal for h1 needs a round/);
  });

  it("regular players' package deals can't include a captain or a captain's deal", () => {
    const setup = volleyball();
    setup.links = [
      ["h1", "h2"],
      ["h2", "h1"],
    ];
    expect(validateSeasonSetup(setup)).toEqual([]);
    setup.links = [
      ["p1", "h1"],
      ["h1", "p1"],
    ];
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/p1 is in a package deal with h1 and also a captain/);
  });

  it("enforces exact player counts", () => {
    const setup = volleyball();
    setup.playerIds = setup.playerIds.filter((id) => id !== "h17");
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/exactly 28 players/);
  });

  it("allows extra players in at-least mode but not too few", () => {
    const setup = volleyball({ countMode: "at_least" });
    setup.playerIds.push("h18");
    setup.playerPositions.h18 = H;
    expect(validateSeasonSetup(setup)).toEqual([]);
    setup.playerIds = setup.playerIds.filter((id) => !["h17", "h18", "h16"].includes(id));
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/at least 28/);
  });

  it("rejects a captain and partner locked to the same round", () => {
    const setup = volleyball();
    setup.teams[0].packageDeals[0].round = 1;
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/same round/);
  });

  it("rejects position counts that don't add up to the rounds", () => {
    const setup = volleyball();
    setup.positionLimits = { [H]: 5, [S]: 1 };
    expect(validateSeasonSetup(setup).join(" ")).toMatch(/add up to 6/);
  });

  it("requires unique draft slots to start", () => {
    const setup = volleyball();
    setup.teams[1].draftSlot = 1;
    expect(validateSeasonSetup(setup, { starting: true }).join(" ")).toMatch(/unique draft slot/);
  });
});

describe("trades", () => {
  const rosters = {
    t1: ["c1", "p1", "h1", "h2", "h3", "h4", "s1"],
    t2: ["c2", "s2", "h5", "h6", "h7", "h8", "h9"],
  };

  it("allows a like-for-like swap", () => {
    expect(validateTrade(volleyball(), rosters, "t1", "t2", ["h1", "s1"], ["h5", "s2"]).ok).toBe(true);
  });

  it("requires the same number of players on each side", () => {
    expect(validateTrade(volleyball(), rosters, "t1", "t2", ["h1"], ["h5", "h6"]).ok).toBe(false);
  });

  it("rejects trades that break position counts", () => {
    expect(validateTrade(volleyball(), rosters, "t1", "t2", ["s1"], ["h5"]).ok).toBe(false);
  });

  it("can't trade captains or package-deal players", () => {
    expect(validateTrade(volleyball(), rosters, "t1", "t2", ["p1"], ["s2"]).ok).toBe(false);
  });
});

describe("utilities", () => {
  it("makes slugs once and dedupes them", () => {
    expect(slugify("José", "O'Brien")).toBe("jose-o-brien");
    expect(uniqueSlug("mike-smith", ["mike-smith", "mike-smith-2"])).toBe("mike-smith-3");
  });

  it("names teams after the captain", () => {
    expect(defaultTeamName(" Mike ")).toBe("Team Mike");
  });

  it("builds group text links per platform", () => {
    const phones = ["(555) 010-0001", "+1 555 010 0002", null];
    expect(smsGroupLink(phones, "ios")).toBe("sms://open?addresses=5550100001,+15550100002");
    expect(smsGroupLink(phones, "other")).toBe("sms:5550100001,+15550100002");
    expect(smsGroupLink([null], "other")).toBeNull();
  });
});

describe("positions without a count (any number)", () => {
  // Setters counted (2 per team), hitters any number; extra hitters in the pool are fine
  function anyHitters(): SeasonSetup {
    const s = volleyball({ countMode: "at_least" });
    s.positionLimits = { [S]: 2, [H]: 0 };
    for (let i = 18; i <= 25; i++) {
      s.playerIds.push(`h${i}`);
      s.playerPositions[`h${i}`] = H;
    }
    return s;
  }

  it("setup is valid when counted positions fit in the rounds", () => {
    expect(validateSeasonSetup(anyHitters())).toEqual([]);
  });

  it("flags counted positions that don't fit", () => {
    const s = anyHitters();
    s.positionLimits = { [S]: 8, [H]: 0 };
    expect(validateSeasonSetup(s).some((e) => e.includes("only 7 rounds"))).toBe(true);
  });

  it("allows any-number players until the remaining picks are needed for counted positions", () => {
    const s = anyHitters();
    // t3: captain c3 (H, round 2). Give it 4 more hitters: 5 of 7 spots used, 2 setters still needed
    const picks: Pick[] = ["h1", "h2", "h3", "h4"].map((id, i) => ({ overall: 100 + i, round: i + 3, teamId: "t3", playerId: id }));
    const open = availablePlayers(s, picks, "t3");
    expect(open).toContain("s1");
    expect(open).not.toContain("h5"); // both remaining spots must be setters
  });

  it("still lets a team take hitters while there's room", () => {
    const s = anyHitters();
    expect(availablePlayers(s, [], "t3")).toContain("h5");
  });
});

describe("defaultTeamNames", () => {
  it("adds the last initial when captains share a first name", () => {
    expect(
      defaultTeamNames([
        { first: "Nate", last: "Mensch" },
        { first: "Nate", last: "Gale" },
        { first: "Sam", last: "Lee" },
      ]),
    ).toEqual(["Team NateM", "Team NateG", "Team Sam"]);
  });
  it("uses the whole last name when initials match too", () => {
    expect(
      defaultTeamNames([
        { first: "nate", last: "Mensch" },
        { first: "Nate ", last: "Miller" },
      ]),
    ).toEqual(["Team nateMensch", "Team NateMiller"]);
  });
});
