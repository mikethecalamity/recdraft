import { describe, expect, it } from "vitest";
import { safeNext } from "./redirect";

describe("safeNext", () => {
  const origin = "https://recdraft.app";
  it("allows paths and same-site URLs", () => {
    expect(safeNext("/admin/bvla", origin)).toBe("/admin/bvla");
    expect(safeNext("https://recdraft.app/bvla/2027?x=1", origin)).toBe("/bvla/2027?x=1");
  });
  it("blocks other sites and protocol-relative tricks", () => {
    expect(safeNext("https://evil.com/admin", origin)).toBe("/admin");
    expect(safeNext("//evil.com", origin)).toBe("/admin");
    expect(safeNext(null, origin)).toBe("/admin");
  });
});
