import { describe, expect, it } from "vitest";
import { cleanUrl, displayUrl } from "./url";

describe("cleanUrl", () => {
  it("adds https:// when missing and keeps existing schemes", () => {
    expect(cleanUrl("bvla.org")).toEqual({ url: "https://bvla.org/" });
    expect(cleanUrl(" http://bvla.org/schedule ")).toEqual({ url: "http://bvla.org/schedule" });
  });
  it("treats blank as no link", () => {
    expect(cleanUrl("")).toEqual({ url: null });
    expect(cleanUrl(null)).toEqual({ url: null });
  });
  it("rejects things that aren't web addresses", () => {
    expect(cleanUrl("not a link")).toHaveProperty("error");
    expect(cleanUrl("localhost")).toHaveProperty("error");
  });
});

describe("displayUrl", () => {
  it("drops the scheme, www and trailing slash", () => {
    expect(displayUrl("https://www.bvla.org/")).toBe("bvla.org");
    expect(displayUrl("https://bvla.org/spring")).toBe("bvla.org/spring");
  });
});
