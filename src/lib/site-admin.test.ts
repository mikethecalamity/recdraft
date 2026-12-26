import type { User } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("react", () => ({ cache: (fn: unknown) => fn }));
vi.mock("./auth", () => ({}));
vi.mock("./site-admin-settings", () => ({ settingsSiteAdmins: () => ["boss@example.com"], siteAdminLoginExpired: () => false }));
const table = { upsert: async () => ({}), select: () => ({ eq: () => ({ returns: async () => ({ data: [] }) }) }) };
vi.mock("./supabase/server", () => ({ createAdminClient: () => ({ from: () => table }) }));
const { isSiteAdmin } = await import("./site-admin");

it("trusts a site admin's email only once it's confirmed", async () => {
  const user = { id: "u1", email: "Boss@example.com" } as User;
  expect(await isSiteAdmin(user)).toBe(false);
  expect(await isSiteAdmin({ ...user, email_confirmed_at: "2026-12-01T00:00:00Z" })).toBe(true);
});
