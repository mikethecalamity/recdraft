import { describe, expect, it } from "vitest";
import { tileFor } from "./sponsor-tile";

/** n pixels of one color, plus `clear` fully transparent ones */
function px(rgba: [number, number, number, number], n: number, clear = 0) {
  const out = new Uint8ClampedArray((n + clear) * 4);
  for (let i = 0; i < n; i++) out.set(rgba, i * 4);
  return out;
}

describe("tileFor", () => {
  it("puts white logos on a dark tile", () => {
    expect(tileFor(px([255, 255, 255, 255], 30, 70))).toBe("dark");
  });
  it("puts black and colorful logos on a light tile", () => {
    expect(tileFor(px([0, 0, 0, 255], 30, 70))).toBe("light");
    expect(tileFor(px([16, 120, 220, 255], 30, 70))).toBe("light");
  });
  it("logos with their own background get a light tile", () => {
    expect(tileFor(px([255, 255, 255, 255], 100))).toBe("light");
  });
  it("empty images get a light tile", () => {
    expect(tileFor(px([0, 0, 0, 0], 0, 50))).toBe("light");
  });
});
