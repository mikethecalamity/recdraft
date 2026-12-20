import { describe, expect, it } from "vitest";
import { admin, after, captain, explore, freshDb, type Mutation, type Property, type Scenario } from "./model";

// Every order of every actor's steps in each scenario. Run:
//   npx vitest run --config verification/pick-saving/vitest.config.mts
// A failure prints the shortest sequence of steps that breaks the property.

const midDraft = () => after([["admin", "a"]]); // #3 (t2) is taken, #4 (t1) is on the clock

const SCENARIOS = {
  /** Two captains and an admin picking, placing package-deal partners and pausing, at the same time */
  picking: {
    name: "picking",
    start: midDraft(),
    actors: [captain("t1"), captain("t2"), admin("admin", ["pick", "placeDeal", "pause"], 2)],
  },
  /** The admin reshuffles the order while captains make the first pick */
  reshuffle: { name: "reshuffle", start: freshDb(), actors: [captain("t1"), captain("t2"), admin("admin", ["reshuffle"], 1)] },
  /** The admin undoes while captains pick */
  undo: { name: "undo", start: midDraft(), actors: [captain("t1"), captain("t2"), admin("admin", ["pick", "undo"], 2)] },
  /** Two admins: one undoes a waiting package deal while the other places its partners */
  undoDeal: {
    name: "undo vs placing partners",
    start: midDraft(),
    actors: [admin("admin 1", ["pick", "undo"], 2), admin("admin 2", ["placeDeal"], 1)],
  },
} satisfies Record<string, Scenario>;

const cache = new Map<string, ReturnType<typeof explore>>();
function run(s: Scenario, mutations: Mutation[] = []) {
  const k = `${s.name}|${mutations.join(",")}`;
  if (!cache.has(k)) cache.set(k, explore(s, mutations));
  return cache.get(k)!;
}

/** Passes when the property holds in every order; otherwise fails with the shortest path that breaks it */
function holds(s: Scenario, property: Property, mutations: Mutation[] = []) {
  expect(run(s, mutations).truncated, `"${s.name}" hit the state limit: the search is incomplete`).toBe(false);
  const v = run(s, mutations).violations.find((x) => x.property === property);
  expect(v?.steps ?? [], `${property} breaks in "${s.name}":\n  ${v?.steps.join("\n  ")}`).toEqual([]);
}
function breaks(s: Scenario, property: Property, mutations: Mutation[]) {
  expect(run(s, mutations).violations.map((v) => v.property)).toContain(property);
}

describe("pick saving: holds today", () => {
  for (const s of Object.values(SCENARIOS)) {
    it(`${s.name}: no slot or player is filled twice`, () => holds(s, "AtMostOnce"));
    it(`${s.name}: a tap only saves the pick its screen showed`, () => holds(s, "OnlyTheSlotOnScreen"));
  }
  for (const p of ["RightTeam", "InTurn", "NotWhileDealWaits", "NoOrphanDealPicks"] as const)
    it(`picking (no undo or reshuffle): ${p}`, () => holds(SCENARIOS.picking, p));
});

describe("pick saving: the three races found on Dec 20 stay fixed", () => {
  it("1. reshuffle: a pick saves for the team whose slot it is", () => holds(SCENARIOS.reshuffle, "RightTeam"));
  it("2. undo: a pick only saves when every earlier slot is filled", () => holds(SCENARIOS.undo, "InTurn"));
  it("2. undo: no pick saves while a package deal waits", () => holds(SCENARIOS.undo, "NotWhileDealWaits"));
  it("3. undo vs placing partners: no partner stays without the pick that brought it", () =>
    holds(SCENARIOS.undoDeal, "NoOrphanDealPicks"));
});

describe("each property can fail (broken variants of the real code)", () => {
  it("without the board check, a reshuffle sends a pick to the wrong team", () =>
    breaks(SCENARIOS.reshuffle, "RightTeam", ["noBoardCheck"]));
  it("without the board check, an undo lets a pick save out of turn", () => breaks(SCENARIOS.undo, "InTurn", ["noBoardCheck"]));
  it("without the board check, an undo splits a package deal", () => breaks(SCENARIOS.undoDeal, "NoOrphanDealPicks", ["noBoardCheck"]));
  // The board check and the unique constraints each stop a double fill on their own
  it("without the unique constraints and the board check, two picks fill one slot", () =>
    breaks(SCENARIOS.picking, "AtMostOnce", ["noUniqueConstraint", "noBoardCheck"]));
  it("without the stale-pick guard, a late tap lands on the next pick", () =>
    breaks(SCENARIOS.picking, "OnlyTheSlotOnScreen", ["noStaleGuard"]));
  it("without the waiting-deal check, picks go on while a deal waits", () =>
    breaks(SCENARIOS.picking, "NotWhileDealWaits", ["noPendingCheck"]));
});
