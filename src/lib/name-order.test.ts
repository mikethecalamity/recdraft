import { describe, expect, it } from "vitest";
import { firstNameKey, lastNameKey, leagueAz } from "./name-order";

describe("name order", () => {
  it("sorts by first or last name", () => {
    const names = ["Pat Morgan", "Casey Abbot", "Riley Zane"];
    expect([...names].sort((a, b) => firstNameKey(a).localeCompare(firstNameKey(b)))).toEqual(["Casey Abbot", "Pat Morgan", "Riley Zane"]);
    expect([...names].sort((a, b) => lastNameKey(a).localeCompare(lastNameKey(b)))).toEqual(["Casey Abbot", "Pat Morgan", "Riley Zane"]);
    expect(lastNameKey("Jo Van Dyke")).toBe("van dyke jo");
    expect(lastNameKey("Cher")).toBe("cher");
  });
  it("reads the league default", () => {
    expect(leagueAz("Pat Morgan", "pat morgan")).toBe("first");
    expect(leagueAz("Pat Morgan", "morgan pat")).toBe("last");
  });
});
