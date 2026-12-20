import { describe, expect, it } from "vitest";
import { retryDelay } from "./retry-delay";

describe("retryDelay", () => {
  it("backs off and caps at 30s", () => {
    expect([1, 2, 3, 4, 5, 6, 50].map((n) => retryDelay(n, 0))).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000]);
    expect([1, 2, 3, 4, 5].map((n) => retryDelay(n, 1))).toEqual([3_000, 6_000, 12_000, 24_000, 30_000]);
  });
  it("treats 0 like the first failure", () => {
    expect(retryDelay(0, 0)).toBe(2_000);
  });
});
