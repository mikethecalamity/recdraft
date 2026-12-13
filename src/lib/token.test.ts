import { describe, expect, it } from "vitest";
import { newToken } from "./token";

describe("newToken", () => {
  it("is letters and numbers only", () => {
    for (let i = 0; i < 200; i++) expect(newToken()).toMatch(/^[A-Za-z0-9]{24}$/);
  });
  it("doesn't repeat", () => {
    expect(new Set(Array.from({ length: 500 }, () => newToken())).size).toBe(500);
  });
});
