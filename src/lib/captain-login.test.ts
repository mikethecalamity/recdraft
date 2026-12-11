import { describe, expect, it } from "vitest";
import { captainLoginEmail } from "./captain-login";

describe("captainLoginEmail", () => {
  it("uses their email, lowercased", () => {
    expect(captainLoginEmail("abc", " Mel@Example.com ")).toBe("mel@example.com");
  });
  it("falls back to a stand-in address with no email", () => {
    expect(captainLoginEmail("abc", null)).toBe("player-abc@players.recdraft.app");
    expect(captainLoginEmail("abc", "  ")).toBe("player-abc@players.recdraft.app");
  });
});
