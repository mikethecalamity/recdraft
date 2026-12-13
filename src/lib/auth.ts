import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { accountName } from "./account-name";
import { createAdminClient, createClient } from "./supabase/server";
import { settingsSiteAdmins, siteAdminLoginExpired } from "./site-admin-settings";
import type { AdminRole, League } from "./types";

/** The signed-in user, or null. Verified with Supabase on every call (not just the cookie). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  // Invited site admins (not the founder) log in again every 24 hours
  if (user && siteAdminLoginExpired(user.last_sign_in_at, Date.now()) && (await isInvitedSiteAdmin(user.email))) {
    await supabase.auth.signOut({ scope: "global" }).catch(() => {});
    return null;
  }
  return user;
});

/** Someone added from the Site admin page (not the founder in the SITE_ADMIN_EMAILS setting). */
export async function isInvitedSiteAdmin(email: string | null | undefined): Promise<boolean> {
  const e = email?.toLowerCase();
  if (!e || settingsSiteAdmins().includes(e)) return false;
  const { data } = await createAdminClient().from("site_admins").select("email").eq("email", e).eq("from_settings", false).maybeSingle();
  return !!data;
}

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/admin/login");
  return user;
}

/** Admin pages: anyone who hasn't given their first and last name goes to Account first. */
export async function requireNamedUser() {
  const user = await requireUser();
  if (!accountName(user)) redirect("/account?name=1");
  return user;
}

/**
 * Loads a league by slug and confirms the signed-in user is one of its admins.
 * Use in every admin page and server action that touches a league.
 */
export const requireLeagueAdmin = cache(async (slug: string) => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("*").eq("slug", slug).maybeSingle<League>();
  if (!league) notFound();

  const { data: admin } = await supabase
    .from("league_admins")
    .select("role")
    .eq("league_id", league.id)
    .eq("user_id", user.id)
    .maybeSingle<{ role: AdminRole }>();
  if (!admin) {
    // Site admins can open any league, as an owner would (and it's logged)
    const { isSiteAdmin, logSiteAdminVisit } = await import("./site-admin");
    if (!(await isSiteAdmin(user))) notFound(); // don't reveal admin pages of other people's leagues
    await logSiteAdminVisit(user.email!, league);
    return { user, league, supabase, role: "owner" as AdminRole, siteAdmin: true };
  }

  // Site admins who are a plain admin here still get owner powers (manage owners and admins)
  if (admin.role !== "owner") {
    const { isSiteAdmin } = await import("./site-admin");
    if (await isSiteAdmin(user)) return { user, league, supabase, role: "owner" as AdminRole, siteAdmin: false };
  }
  return { user, league, supabase, role: admin.role, siteAdmin: false };
});

/** Like requireLeagueAdmin, but only owners (who manage the admin list) pass. */
export async function requireLeagueOwner(slug: string) {
  const admin = await requireLeagueAdmin(slug);
  if (admin.role !== "owner") throw new Error("Only league owners can do that.");
  return admin;
}
