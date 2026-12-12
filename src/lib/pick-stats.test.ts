import { describe, expect, it } from "vitest";
import { formatPick, pickStats } from "./pick-stats";

const e = (
  season: string,
  round: number | null,
  overall: number | null,
  extra: Partial<{ wasCaptain: boolean; hasPartner: boolean }> = {},
) => ({
  season,
  round,
  overall,
  wasCaptain: false,
  hasPartner: false,
  ...extra,
});

describe("pickStats", () => {
  it("is null with no real picks", () => {
    expect(pickStats([])).toBeNull();
    expect(pickStats([e("S2", 2, null, { wasCaptain: true }), e("S1", 3, 14, { hasPartner: true })])).toBeNull();
  });

  it("averages, and finds most recent, highest and lowest", () => {
    const s = pickStats([e("Fall", 3, 32), e("Spring", 2, 18), e("Old", 4, 47), e("Cap", 1, 3, { wasCaptain: true })])!;
    expect(s.count).toBe(3);
    // Weights 1, 0.75, 0.5625: (32 + 18*0.75 + 47*0.5625) / 2.3125 = 31.1
    expect(s.average).toEqual({ round: 3, overall: 31.1 });
    expect(s.mostRecent.season).toBe("Fall");
    expect(s.highest).toEqual({ season: "Spring", round: 2, overall: 18 });
    expect(s.lowest).toEqual({ season: "Old", round: 4, overall: 47 });
    expect(formatPick(s.highest)).toBe("R2 (#18)");
  });

  it("gives ties to the most recent season", () => {
    const s = pickStats([e("New", 1, 5), e("Old", 1, 5)])!;
    expect(s.highest.season).toBe("New");
    expect(s.lowest.season).toBe("New");
  });
});
