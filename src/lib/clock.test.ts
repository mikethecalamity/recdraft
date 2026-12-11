import { describe, expect, it } from "vitest";
import { adjustedRemaining, formatClock } from "./clock";

describe("pick timer", () => {
  it("adds the difference when the timer gets longer", () => {
    expect(adjustedRemaining(22_000, 60, 120)).toBe(82_000);
    expect(adjustedRemaining(-5_000, 60, 90)).toBe(30_000); // ran out: starts from 0
  });
  it("drops to the new time only when above it", () => {
    expect(adjustedRemaining(100_000, 120, 60)).toBe(60_000);
    expect(adjustedRemaining(40_000, 120, 60)).toBe(40_000);
  });
  it("formats", () => {
    expect(formatClock(82_000)).toBe("1:22");
    expect(formatClock(6_100)).toBe("0:07");
    expect(formatClock(-3)).toBe("0:00");
  });
});
