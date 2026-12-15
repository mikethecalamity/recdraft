import { describe, expect, it } from "vitest";
import { contactRules, missingContact, needsText } from "./contact-rules";

describe("contact rules", () => {
  it("defaults to phone required, email optional", () => {
    const r = contactRules({});
    expect(missingContact(r, "player", { phone: "", email: "a@b.co" })).toEqual(["phone number"]);
    expect(missingContact(r, "captain", { phone: "555", email: null })).toEqual([]);
  });
  it("follows the league's choices", () => {
    const r = contactRules({ require_player_phone: false, require_player_email: true, require_captain_email: true });
    expect(missingContact(r, "player", { phone: "555" })).toEqual(["email"]);
    expect(missingContact(r, "captain", null)).toEqual(["phone number", "email"]);
    expect(needsText(["phone number", "email"])).toBe("a phone number and email");
    expect(needsText(["email"])).toBe("an email");
  });
});
