import type { User } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const from = vi.fn(() => ({ select: () => ({ eq: () => ({ returns: async () => ({ data: [] }) }) }) }));
vi.mock("./supabase/server", () => ({ createAdminClient: () => ({ from }) }));
const { claimInvites } = await import("./invites");

it("looks for invites only once the email is confirmed", async () => {
  const user = { id: "u1", email: "sam@example.com" } as User;
  await claimInvites(user);
  expect(from).not.toHaveBeenCalled();
  await claimInvites({ ...user, email_confirmed_at: "2026-12-01T00:00:00Z" });
  expect(from).toHaveBeenCalledWith("league_invites");
});
