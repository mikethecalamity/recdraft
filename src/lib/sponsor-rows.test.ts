import { describe, expect, it } from "vitest";
import { tilesPerRow } from "./sponsor-tile";

// 4 tiles fit in 4 × 192 + 3 × 12 = 804px
describe("tilesPerRow", () => {
  it("evens out the rows", () => {
    expect(tilesPerRow(6, 804)).toBe(3); // 3 + 3
    expect(tilesPerRow(5, 804)).toBe(3); // 3 + 2
    expect(tilesPerRow(9, 804)).toBe(3); // 3 + 3 + 3
    expect(tilesPerRow(4, 804)).toBe(4);
    expect(tilesPerRow(2, 804)).toBe(2);
  });
  it("one per row when only one fits", () => {
    expect(tilesPerRow(3, 150)).toBe(1);
  });
});
