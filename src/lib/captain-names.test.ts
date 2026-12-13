import { describe, expect, it } from "vitest";
import { captainFirstNames } from "./captain-names";

const p = (first_name: string, last_name: string) => ({ first_name, last_name });

describe("captainFirstNames", () => {
  it("sorts and adds a last initial only to repeated first names", () => {
    const people = [p("Tyler", "Quill"), p("Nate", "Morrow"), p("Ashley", "Vance"), p("Nate", "Gorman")];
    expect(captainFirstNames(people, "first")).toEqual(["Ashley", "Nate G.", "Nate M.", "Tyler"]);
  });
  it("follows the last-name sort", () => {
    const people = [p("Tyler", "Quill"), p("Nate", "Morrow"), p("Ashley", "Vance"), p("Nate", "Gorman")];
    expect(captainFirstNames(people, "last")).toEqual(["Nate G.", "Nate M.", "Tyler", "Ashley"]);
  });
});
