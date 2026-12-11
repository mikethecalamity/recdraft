import { describe, expect, it } from "vitest";
import { deleteBlocker } from "./accounts";

const opts = {
  me: "me",
  siteAdminEmails: new Set(["boss@x.com"]),
  owners: new Map([
    ["L1", ["a"]],
    ["L2", ["a", "b"]],
  ]),
  leagueNames: new Map([
    ["L1", "BVLA"],
    ["L2", "Test"],
  ]),
};

describe("deleting accounts", () => {
  it("blocks the only owner of a league", () => {
    expect(deleteBlocker({ id: "a", email: "a@x.com" }, opts)).toMatch(/Only owner of BVLA/);
  });
  it("allows a co-owner or a non-owner", () => {
    expect(deleteBlocker({ id: "b", email: "b@x.com" }, opts)).toBeNull();
    expect(deleteBlocker({ id: "c", email: "c@x.com" }, opts)).toBeNull();
  });
  it("blocks yourself and site admins", () => {
    expect(deleteBlocker({ id: "me", email: "me@x.com" }, opts)).toMatch(/your own/);
    expect(deleteBlocker({ id: "z", email: "Boss@x.com" }, opts)).toMatch(/site admin/);
  });
});
