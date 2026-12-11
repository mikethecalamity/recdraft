import "server-only";
import { getUser } from "./auth";
import { captainLoginEmail } from "./captain-login";
import { createAdminClient, createClient } from "./supabase/server";
import type { Team } from "./types";

export interface Viewer {
  userId: string | null;
  email: string | null;
  isAdmin: boolean;
  /** Teams this person captains in the season (matched by their login email, or a stand-in for captains with none) */
  captainOf: string[];
}

/**
 * Who's looking at a season: an admin of its league, a captain (their login
 * email matches their player record's email), both, or neither.
 */
export async function getViewer(leagueId: string, teams: Pick<Team, "id" | "captain_player_id">[]): Promise<Viewer> {
  const user = await getUser();
  if (!user) return { userId: null, email: null, isAdmin: false, captainOf: [] };

  const supabase = await createClient();
  const { data: admin } = await supabase
    .from("league_admins")
    .select("user_id, player_id")
    .eq("league_id", leagueId)
    .eq("user_id", user.id)
    .maybeSingle<{ user_id: string; player_id: string | null }>();

  let captainOf: string[] = [];
  const email = user.email?.toLowerCase() ?? null;
  if (email && teams.length) {
    // Contact info is private, so read it with the server key
    const { data: contacts } = await createAdminClient()
      .from("player_contacts")
      .select("player_id, email")
      .in(
        "player_id",
        teams.map((t) => t.captain_player_id),
      )
      .returns<{ player_id: string; email: string | null }[]>();
    const emailOf = new Map((contacts ?? []).map((c) => [c.player_id, c.email]));
    // Their email, or the stand-in login of a captain with none
    captainOf = teams.filter((t) => captainLoginEmail(t.captain_player_id, emailOf.get(t.captain_player_id)) === email).map((t) => t.id);
  }
  // Admins who linked their login to their player record ("Also a player"): that decides
  // which team they captain (email matches are ignored, e.g. one email on several test captains)
  if (admin?.player_id) {
    captainOf = teams.filter((t) => t.captain_player_id === admin.player_id).map((t) => t.id);
  }

  const { isSiteAdmin } = await import("./site-admin");
  return { userId: user.id, email, isAdmin: !!admin || (await isSiteAdmin(user)), captainOf };
}
