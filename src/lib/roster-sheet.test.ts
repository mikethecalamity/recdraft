import { describe, expect, it } from "vitest";
import { buildRosterSheet, mayOverflow, TEAM_COLORS, textOn } from "./roster-sheet";

const names: Record<string, string> = { c1: "Nate Mensch", a: "zed Young", b: "Amy Fox", c: "Bo Diaz", c2: "Ashley Nelson", d: "Cy Ray" };
const sheet = buildRosterSheet({
  teams: [
    { id: "t2", name: "Ashkickers", captainId: "c2", draftSlot: 2 },
    { id: "t1", name: "Better Call Ball", captainId: "c1", draftSlot: 1 },
  ],
  members: { t1: ["c1", "a", "b", "c"], t2: ["c2", "d"] },
  name: (id) => names[id],
  positionOf: (id) => ({ a: "set", b: "hit", c: "set", d: null })[id] ?? null,
  positions: [
    { id: "set", name: "Setter", color: "#f00" },
    { id: "hit", name: "Hitter", color: "#0f0" },
  ],
  captainOnTeam: true,
});

describe("buildRosterSheet", () => {
  it("orders teams by draft slot with fixed colors", () => {
    expect(sheet.map((t) => [t.name, t.color])).toEqual([
      ["Better Call Ball", TEAM_COLORS[0]],
      ["Ashkickers", TEAM_COLORS[1]],
    ]);
  });
  it("puts the captain on top and groups the rest by position, alphabetically", () => {
    expect(sheet[0].captain).toBe("Nate Mensch");
    expect(sheet[0].groups).toEqual([
      { position: "Setter", color: "#f00", players: ["Bo Diaz", "zed Young"] },
      { position: "Hitter", color: "#0f0", players: ["Amy Fox"] },
    ]);
    expect(sheet[1].groups).toEqual([{ position: "Other", color: null, players: ["Cy Ray"] }]);
  });
  it("lists the captain apart, under no heading, when the season has no positions", () => {
    const [team] = buildRosterSheet({
      teams: [{ id: "t1", name: "Otters", captainId: "c1", draftSlot: 1 }],
      members: { t1: ["c1", "a"] },
      name: (id) => names[id],
      positionOf: () => null,
      positions: [],
      captainOnTeam: true,
    });
    expect(team).toMatchObject({ captain: "Nate Mensch", captainPosition: null, groups: [{ position: null, players: ["zed Young"] }] });
  });
  it("picks readable text colors", () => {
    expect(textOn("#F4D58D")).toBe("#111111");
    expect(textOn("#3D405B")).toBe("#ffffff");
  });
  it("clips only cards with text that might not fit (4 cards across: 355 wide)", () => {
    const card = (over: object) => mayOverflow({ ...sheet[0], ...over }, 355);
    expect(card({})).toBe(false);
    expect(card({ captain: "Samantha Featherstone", captainPosition: "Setter" })).toBe(false);
    expect(card({ captain: "SAMANTHA FEATHERSTONE", captainPosition: "Setter" })).toBe(true);
    expect(card({ captain: "Featherstonehaughsmith", captainPosition: "Setter" })).toBe(false);
    expect(card({ captain: "Featherstonehaughsmith", captainPosition: null })).toBe(true);
    expect(card({ groups: [{ position: null, color: null, players: ["Alexandria Featherstone-Montgomery"] }] })).toBe(true);
    expect(card({ name: "The Extremely Long Team Name That Goes On" })).toBe(true);
    expect(card({ name: "Supercalifragilisticexpialidocious" })).toBe(true);
  });
});
