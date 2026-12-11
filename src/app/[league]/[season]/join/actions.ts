"use server";

import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { createAdminClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

const SENT = "If that email is on file for one of this season's captains, a login link is on its way. Check your spam folder too.";

/** Emails a captain a login link, but only if the email belongs to a captain in this season. */
export async function requestCaptainLink(leagueSlug: string, seasonSlug: string, _: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter your email." };

  const db = createAdminClient();
  const { data: league } = await db.from("leagues").select("id").eq("slug", leagueSlug).maybeSingle<{ id: string }>();
  const { data: season } = league
    ? await db.from("seasons").select("id").eq("league_id", league.id).eq("slug", seasonSlug).maybeSingle<{ id: string }>()
    : { data: null };
  if (!season) return { error: "Season not found." };

  const { data: teams } = await db.from("teams").select("captain_player_id").eq("season_id", season.id).returns<{ captain_player_id: string }[]>();
  const captainIds = (teams ?? []).map((t) => t.captain_player_id);
  const { data: match } = captainIds.length
    ? await db.from("player_contacts").select("player_id").in("player_id", captainIds).eq("email", email).limit(1) // citext: case-insensitive
    : { data: [] };
  // Same message either way, so this can't be used to find out who's a captain
  if (!match?.length) return { message: SENT };

  const origin = (await headers()).get("origin") ?? "";
  const { error } = await createStatelessClient(supabaseUrl(), supabasePublishableKey(), {
    auth: { persistSession: false },
  }).auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: `${origin}/${leagueSlug}/${seasonSlug}` } });
  if (error?.status === 429) return { error: "Too many emails were sent recently. Try again in a few minutes." };
  if (error) return { error: "The login email couldn't be sent right now. Ask your league admin for help." };
  return { message: SENT };
}
