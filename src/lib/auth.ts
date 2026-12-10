import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type { League } from "./types";

/** The signed-in user, or null. Verified with Supabase on every call (not just the cookie). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/admin/login");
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
    .select("user_id")
    .eq("league_id", league.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!admin) notFound(); // don't reveal admin pages of other people's leagues

  return { user, league, supabase };
});
