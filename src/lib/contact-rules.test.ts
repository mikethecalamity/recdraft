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

describe("captainsSee", () => {
  it("defaults to both, and hides the other kind", async () => {
    const { captainsSee, forCaptain } = await import("./contact-rules");
    expect(captainsSee({})).toBe("both");
    expect(captainsSee({ captains_see_contact: "phone" })).toBe("phone");
    const c = { phone: "555-0100", email: "sam@example.com" };
    expect(forCaptain(c, "phone")).toEqual({ phone: "555-0100", email: null });
    expect(forCaptain(c, "email")).toEqual({ phone: null, email: "sam@example.com" });
    expect(forCaptain(c, "both")).toEqual(c);
  });
});
