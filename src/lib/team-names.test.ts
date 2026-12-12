import { describe, expect, it } from "vitest";
import { tooSimilarTeamName } from "./team-names";

describe("tooSimilarTeamName", () => {
  const taken = ["Fuzzy Dice", "Team NateG", "Rip It", "Red"];
  it("catches near-duplicates", () => {
    expect(tooSimilarTeamName("Fuzzzy Die", taken)).toBe("Fuzzy Dice");
    expect(tooSimilarTeamName("fuzzy-dice!", taken)).toBe("Fuzzy Dice");
    expect(tooSimilarTeamName("Ripit", taken)).toBe("Rip It");
    expect(tooSimilarTeamName("Team Red", taken)).toBe("Red");
    expect(tooSimilarTeamName("Team NateGG", taken)).toBe("Team NateG");
  });
  it("allows names that are clearly different", () => {
    expect(tooSimilarTeamName("Fuzzy Bunnies", taken)).toBeNull();
    expect(tooSimilarTeamName("Bed", taken)).toBeNull();
    expect(tooSimilarTeamName("Rip Tide", taken)).toBeNull();
    expect(tooSimilarTeamName("Spike Force", taken)).toBeNull();
  });
});
