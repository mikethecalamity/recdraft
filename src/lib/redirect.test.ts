import { describe, expect, it } from "vitest";
import { safeNext } from "./redirect";

describe("safeNext", () => {
  const origin = "https://recdraft.app";
  it("allows paths and same-site URLs", () => {
    expect(safeNext("/admin/sandbar", origin)).toBe("/admin/sandbar");
    expect(safeNext("https://recdraft.app/sandbar/2027?x=1", origin)).toBe("/sandbar/2027?x=1");
  });
  it("takes the address with or without www as the same site", () => {
    const invite = "/account?welcome=sandbar%2Fmain";
    expect(safeNext(`https://recdraft.app${invite}`, "https://www.recdraft.app")).toBe(invite);
    expect(safeNext(`https://www.recdraft.app${invite}`, origin)).toBe(invite);
    expect(safeNext("https://www.evil.com/admin", origin)).toBe("/admin");
    expect(safeNext("https://www.recdraft.app.evil.com/admin", origin)).toBe("/admin");
    expect(safeNext("http://recdraft.app/admin/x", origin)).toBe("/admin");
  });
  it("blocks other sites and protocol-relative tricks", () => {
    expect(safeNext("https://evil.com/admin", origin)).toBe("/admin");
    expect(safeNext("//evil.com", origin)).toBe("/admin");
    expect(safeNext("/.//evil.com", origin)).toBe("/admin");
    expect(safeNext("/a/..//evil.com", origin)).toBe("/admin");
    expect(safeNext("/\\evil.com", origin)).toBe("/admin");
    expect(safeNext("blob:https://recdraft.app/x", origin)).toBe("/admin");
    expect(safeNext(null, origin)).toBe("/admin");
  });
});
