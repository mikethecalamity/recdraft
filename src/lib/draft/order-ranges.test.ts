import { describe, expect, it } from "vitest";
import { pickRangeProblem, shuffleDraftSlotsWithin } from "./order";

const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe("shuffleDraftSlotsWithin", () => {
  it("keeps every team in its range", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const ranges = { a: { min: 1, max: 4 }, b: { min: 5, max: 8 }, c: { min: 1, max: 3 }, d: { min: 1, max: 1 } };
    for (let k = 0; k < 50; k++) {
      const s = shuffleDraftSlotsWithin(ids, ranges)!;
      expect(new Set(Object.values(s)).size).toBe(8);
      expect(s.d).toBe(1);
      expect(s.a).toBeGreaterThanOrEqual(1);
      expect(s.a).toBeLessThanOrEqual(4);
      expect(s.b).toBeGreaterThanOrEqual(5);
      expect(s.c).toBeLessThanOrEqual(3);
      expect(pickRangeProblem(s, ranges, 8, (id) => id)).toBeNull();
    }
  });

  it("is null when the ranges can't all fit", () => {
    expect(shuffleDraftSlotsWithin(["a", "b", "c"], { a: { min: 1, max: 1 }, b: { min: 1, max: 1 } }, seq([0.3]))).toBeNull();
  });

  it("treats no range as any pick", () => {
    expect(Object.values(shuffleDraftSlotsWithin(["a", "b"], {})!).sort()).toEqual([1, 2]);
  });
});

describe("pickRangeProblem", () => {
  it("names the team that's out of range", () => {
    expect(pickRangeProblem({ joe: 6 }, { joe: { min: 1, max: 4 } }, 8, () => "Team Joe")).toBe("Team Joe must pick 1–4.");
    expect(pickRangeProblem({ joe: 2 }, { joe: { min: 1, max: 1 } }, 8, () => "Team Joe")).toBe("Team Joe must pick #1.");
  });
});
