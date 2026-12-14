import { describe, expect, it } from "vitest";
import { trayRows } from "./tray-rows";

describe("trayRows", () => {
  it("uses the fewest rows that fit, the same for every group", () => {
    expect(trayRows([34, 11], 9)).toBe(6); // 6 + 2 columns
    expect(trayRows([45], 9)).toBe(5);
    expect(trayRows([3, 2, 1], 2)).toBe(3); // too narrow: one column each
  });
});
