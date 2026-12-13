import { describe, expect, it } from "vitest";
import { weightedMedian, xRanks, xScores, type XRankInput } from "./xrank";

const base = (over: Partial<XRankInput> = {}): XRankInput => ({
  players: ["a", "b", "c", "d"].map((id) => ({ id, sortKey: id })),
  history: new Map(),
  official: null,
  captains: [],
  ...over,
});

describe("xRank", () => {
  it("compares seasons of different sizes", () => {
    // a: pick 10 of 100 (10%); b: pick 6 of 30 (20%)
    const r = xRanks(
      base({
        history: new Map([
          ["a", [{ overall: 10, drafted: 100 }]],
          ["b", [{ overall: 6, drafted: 30 }]],
        ]),
      }),
    );
    expect(r.get("a")).toBe(1);
    expect(r.get("b")).toBe(2);
    expect(r.has("c")).toBe(false);
  });
  it("counts recent seasons more", () => {
    const s = xScores(
      base({
        history: new Map([
          [
            "a",
            [
              { overall: 1, drafted: 10 },
              { overall: 10, drafted: 10 },
            ],
          ],
        ]),
      }),
    );
    expect(s.get("a")!).toBeLessThan(0.55); // closer to the recent 10% than the old 100%
  });
  it("uses the official mock for new players", () => {
    const r = xRanks(
      base({
        official: {
          spots: new Map([
            ["c", 2],
            ["d", 1],
          ]),
          size: 10,
        },
      }),
    );
    expect([r.get("d"), r.get("c")]).toEqual([1, 2]);
  });
  it("waits for 3 captain mocks", () => {
    const mock = (spot: number) => ({ spots: new Map([["c", spot]]), size: 10 });
    expect(xScores(base({ captains: [mock(1), mock(1)] })).has("c")).toBe(false);
    expect(xScores(base({ captains: [mock(1), mock(3), mock(9)] })).get("c")).toBeCloseTo(0.3); // the middle one
  });
  it("ranks captains and package deals by their locked round", () => {
    const r = xRanks(base({ history: new Map([["a", [{ overall: 5, drafted: 10 }]]]), fixed: new Map([["b", 0.05]]) }));
    expect([r.get("b"), r.get("a")]).toEqual([1, 2]);
  });
  it("blends a locked round with past picks as a regular player", () => {
    // Locked early (0.05), but went 90% of the way down as a regular player; seasons as captain don't count
    const s = xScores(
      base({
        fixed: new Map([["a", 0.05]]),
        history: new Map([
          [
            "a",
            [
              { overall: 9, drafted: 10 },
              { overall: 1, drafted: 10, wasCaptain: true },
            ],
          ],
        ]),
      }),
    );
    expect(s.get("a")).toBeCloseTo((0.5 * 0.05 + 0.5 * 0.9) / 1);
  });
  it("blends sources by weight", () => {
    // history 0.1 (weight 0.5) + official 0.5 (weight 0.25) → 0.233…
    const s = xScores(
      base({ history: new Map([["a", [{ overall: 1, drafted: 10 }]]]), official: { spots: new Map([["a", 5]]), size: 10 } }),
    );
    expect(s.get("a")).toBeCloseTo((0.5 * 0.1 + 0.25 * 0.5) / 0.75);
  });
});

describe("weightedMedian", () => {
  it("is the plain middle with equal weights", () => {
    expect(weightedMedian([1, 3, 9].map((v) => ({ v, w: 1 })))).toBe(3);
    expect(weightedMedian([1, 3].map((v) => ({ v, w: 1 })))).toBe(2);
  });
  it("leans toward heavier values", () => {
    // Two captains at 0.1 outweigh three others at 0.9 (2 vs 1.5)
    const xs = [
      { v: 0.1, w: 1 },
      { v: 0.1, w: 1 },
      { v: 0.9, w: 0.5 },
      { v: 0.9, w: 0.5 },
      { v: 0.9, w: 0.5 },
    ];
    expect(weightedMedian(xs)).toBe(0.1);
  });
});
