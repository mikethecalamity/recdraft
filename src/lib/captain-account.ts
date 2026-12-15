import "server-only";
import type { User } from "@supabase/supabase-js";
import { STAND_IN_DOMAIN } from "./captain-login";
import { isSiteAdmin } from "./site-admin";
import { createAdminClient } from "./supabase/server";

export interface CaptainAccount {
  name: string;
  /** Their email on file (null for captains logged in with a stand-in address) */
  email: string | null;
  /** The boards they captain on, newest first */
  boards: { label: string; href: string }[];
}

/**
 * Someone signed in only through a captain link (no admin role, no password): who they are and
 * which boards they captain. null for everyone else (admins see the full Account page).
 */
export async function captainAccount(user: User): Promise<CaptainAccount | null> {
  const db = createAdminClient();
  const { count } = await db.from("league_admins").select("user_id", { count: "exact", head: true }).eq("user_id", user.id);
  if (count) return null;
  if (await isSiteAdmin(user)) return null;

  const email = user.email?.toLowerCase() ?? "";
  // Stand-in logins carry the player's id; otherwise match their email to player contact info
  const standIn = email.endsWith(`@${STAND_IN_DOMAIN}`) ? email.slice("player-".length, email.indexOf("@")) : null;
  let playerIds: string[] = [];
  if (standIn) playerIds = [standIn];
  else if (email) {
    const { data } = await db.from("player_contacts").select("player_id").ilike("email", email).returns<{ player_id: string }[]>();
    playerIds = (data ?? []).map((c) => c.player_id);
  }
  if (!playerIds.length) return null;

  const { data: teams } = await db
    .from("teams")
    .select("name, captain_player_id, seasons!inner(name, slug, starts_on, created_at, archived_at, leagues!inner(name, slug))")
    .in("captain_player_id", playerIds)
    .returns<
      {
        name: string | null;
        captain_player_id: string;
        seasons: {
          name: string;
          slug: string;
          starts_on: string | null;
          created_at: string;
          archived_at: string | null;
          leagues: { name: string; slug: string };
        };
      }[]
    >();
  if (!teams?.length) return null;
  const { data: player } = await db
    .from("players")
    .select("first_name, last_name")
    .eq("id", teams[0].captain_player_id)
    .maybeSingle<{ first_name: string; last_name: string }>();
  const when = (t: (typeof teams)[number]) => t.seasons.starts_on ?? t.seasons.created_at;
  const boards = [...teams]
    .filter((t) => !t.seasons.archived_at)
    .sort((a, b) => when(b).localeCompare(when(a)))
    .map((t) => ({ label: `${t.seasons.leagues.name} – ${t.seasons.name}`, href: `/${t.seasons.leagues.slug}/${t.seasons.slug}` }));
  return {
    name: player ? `${player.first_name} ${player.last_name}`.trim() : "Captain",
    email: standIn ? null : email,
    boards,
  };
}
