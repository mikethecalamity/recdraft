import { describe, expect, it } from "vitest";
import { actorName, kindLabel, type ActorLookup, type ActorRow } from "./activity-names";

const lookup: ActorLookup = {
  teamsBySeason: new Map([
    [
      "s1",
      [
        { names: ["Team Jo"], captainPlayerId: "p1" },
        { names: ["Net Ninjas", "Team Rae"], captainPlayerId: "p2" },
      ],
    ],
  ]),
  playerNames: new Map([
    ["p1", "Jo Quillfeather"],
    ["p2", "Rae Montclove"],
    ["p3", "Sam Dunwick"],
  ]),
  adminPlayer: new Map([["u1", "p3"]]),
};

const row = (r: Partial<ActorRow>): ActorRow => ({
  actor_type: "public",
  actor_label: null,
  season_id: "s1",
  user_id: null,
  detail: null,
  ...r,
});

describe("actorName", () => {
  it("uses the logged captain", () => {
    expect(actorName(row({ actor_type: "captain", actor_label: "Whatever", detail: { actor_player_id: "p2" } }), lookup)).toBe(
      "Rae Montclove (captain)",
    );
  });
  it("finds older captain rows by team name", () => {
    expect(actorName(row({ actor_type: "captain", actor_label: "Team Jo" }), lookup)).toBe("Jo Quillfeather (captain)");
    expect(actorName(row({ actor_type: "captain", actor_label: "Team Jo (Jo Quillfeather)" }), lookup)).toBe("Jo Quillfeather (captain)");
    expect(actorName(row({ actor_type: "captain", actor_label: "Net Ninjas" }), lookup)).toBe("Rae Montclove (captain)");
  });
  it("finds older sign-ins by the captain's full name", () => {
    expect(actorName(row({ actor_type: "captain", actor_label: "Team Rae (Rae Montclove)" }), lookup)).toBe("Rae Montclove (captain)");
    expect(actorName(row({ actor_type: "captain", actor_label: "Team Zed (Zed Nobody)" }), lookup)).toBeNull();
  });
  it("drops the repeated role from the event", () => {
    expect(kindLabel("Captain signed in", true)).toBe("signed in");
    expect(kindLabel("Captain signed in", false)).toBe("captain signed in");
    expect(kindLabel("Viewed the board", true)).toBe("viewed the board");
  });
  it("leaves unknown captains alone", () => {
    expect(actorName(row({ actor_type: "captain", actor_label: "Team Nobody" }), lookup)).toBeNull();
    expect(actorName(row({ actor_type: "captain", actor_label: "Team Jo", season_id: null }), lookup)).toBeNull();
  });
  it("names admins linked to a player", () => {
    expect(actorName(row({ actor_type: "admin", actor_label: "sam@example.com", user_id: "u1" }), lookup)).toBe("Sam Dunwick (admin)");
    expect(actorName(row({ actor_type: "admin", actor_label: "other@example.com", user_id: "u2" }), lookup)).toBeNull();
    const withNames = { ...lookup, adminNames: new Map([["u2", "Lee Harrowgate"]]) };
    expect(actorName(row({ actor_type: "admin", user_id: "u2" }), withNames)).toBe("Lee Harrowgate (admin)");
  });
  it("names older mock draft link rows", () => {
    expect(actorName(row({ actor_type: "guest", actor_label: "Mock draft link (Jo Quillfeather)" }), lookup)).toBe(
      "Jo Quillfeather (mock draft link)",
    );
    const withLink = { ...lookup, mockLinks: new Map([["s1", { name: null, email: "jo@example.com", phone: null }]]) };
    expect(actorName(row({ actor_type: "guest", actor_label: "Mock draft link" }), withLink)).toBe("jo@example.com");
    expect(actorName(row({ actor_type: "guest", actor_label: "Mock draft link" }), lookup)).toBeNull();
  });
  it("leaves everyone else alone", () => {
    expect(actorName(row({ actor_type: "public" }), lookup)).toBeNull();
  });
});
