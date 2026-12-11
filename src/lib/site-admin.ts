import "server-only";
import type { User } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getUser, requireUser } from "./auth";
import { createAdminClient } from "./supabase/server";

/** Emails in the SITE_ADMIN_EMAILS setting (comma-separated): always site admins. */
export function settingsSiteAdmins(): string[] {
  return (process.env.SITE_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Whether this user runs the site. Keeps the database list in step with the
 * SITE_ADMIN_EMAILS setting (so database access rules see them too).
 */
export const isSiteAdmin = cache(async (user: User | null): Promise<boolean> => {
  const email = user?.email?.toLowerCase();
  if (!email) return false;
  const db = createAdminClient();
  const fromSettings = settingsSiteAdmins();

  // Sync the setting into the table: add listed emails, drop ones taken off the list
  if (fromSettings.includes(email)) {
    await db.from("site_admins").upsert({ email, from_settings: true }, { onConflict: "email" });
  }
  const { data: stale } = await db.from("site_admins").select("email").eq("from_settings", true).returns<{ email: string }[]>();
  const removed = (stale ?? []).map((s) => s.email).filter((e) => !fromSettings.includes(e));
  if (removed.length) await db.from("site_admins").delete().in("email", removed).eq("from_settings", true);

  if (fromSettings.includes(email)) return true;
  const { data } = await db.from("site_admins").select("email").eq("email", email).maybeSingle();
  return !!data;
});

/** For /system pages and actions. Looks like a missing page to everyone else. */
export async function requireSiteAdmin(): Promise<User> {
  const user = await requireUser();
  if (!(await isSiteAdmin(user))) notFound();
  return user;
}

export async function viewerIsSiteAdmin(): Promise<boolean> {
  return isSiteAdmin(await getUser());
}

/**
 * Records a site admin opening or changing a league that isn't theirs.
 * Changes (server actions) are always logged; opening at most once an hour per league.
 */
export async function logSiteAdminVisit(email: string, league: { id: string; name: string }): Promise<void> {
  const h = await headers();
  const changed = !!h.get("next-action");
  const db = createAdminClient();
  let path: string | null = null;
  try {
    path = new URL(h.get("referer") ?? "").pathname;
  } catch {
    path = null;
  }
  if (!changed) {
    const { data: recent } = await db
      .from("site_admin_log")
      .select("id")
      .eq("email", email)
      .eq("league_id", league.id)
      .gte("at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
      .limit(1);
    if (recent?.length) return;
  }
  await db.from("site_admin_log").insert({
    email,
    league_id: league.id,
    league_name: league.name,
    action: changed ? "changed" : "opened",
    path: changed ? path : null,
  });
}

/** Open contact messages, for the red count. */
export async function openMessageCount(): Promise<number> {
  const { count } = await createAdminClient()
    .from("contact_messages")
    .select("id", { count: "exact", head: true })
    .eq("status", "open");
  return count ?? 0;
}
