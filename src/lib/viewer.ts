import "server-only";
import { getSignedIn, getUser } from "./auth";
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
  const user = await getSignedIn();
  if (!user) return { userId: null, email: null, isAdmin: false, captainOf: [] };

  const supabase = await createClient();
  const email = user.email?.toLowerCase() ?? null;
  // Admin check and captain match together (one trip, not two)
  const [{ data: admin }, { data: contacts }] = await Promise.all([
    supabase
      .from("league_admins")
      .select("user_id, player_id")
      .eq("league_id", leagueId)
      .eq("user_id", user.id)
      .maybeSingle<{ user_id: string; player_id: string | null }>(),
    email && teams.length
      ? // Contact info is private, so read it with the server key
        createAdminClient()
          .from("player_contacts")
          .select("player_id, email")
          .in(
            "player_id",
            teams.map((t) => t.captain_player_id),
          )
          .returns<{ player_id: string; email: string | null }[]>()
      : Promise.resolve({ data: [] as { player_id: string; email: string | null }[] }),
  ]);

  let captainOf: string[] = [];
  if (email && teams.length) {
    const emailOf = new Map((contacts ?? []).map((c) => [c.player_id, c.email]));
    // Their email, or the stand-in login of a captain with none
    captainOf = teams.filter((t) => captainLoginEmail(t.captain_player_id, emailOf.get(t.captain_player_id)) === email).map((t) => t.id);
  }
  // Admins who linked their login to their player record ("Also a player"): that decides
  // which team they captain (email matches are ignored, e.g. one email on several test captains)
  if (admin?.player_id) {
    captainOf = teams.filter((t) => t.captain_player_id === admin.player_id).map((t) => t.id);
  }

  // League admins don't need the site-admin check
  if (admin) return { userId: user.id, email, isAdmin: true, captainOf };
  // Almost nobody is a site admin: a quick look first, and the full check (which needs the whole account) only for them
  const { isSiteAdmin, isListedSiteAdmin } = await import("./site-admin");
  if (!(await isListedSiteAdmin(user))) return { userId: user.id, email, isAdmin: false, captainOf };
  return { userId: user.id, email, isAdmin: await isSiteAdmin(await getUser()), captainOf };
}

export interface CaptainDraft {
  league: string;
  leagueName: string;
  season: string;
  seasonName: string;
  teamName: string;
  status: string;
}

/**
 * Seasons (not archived) where the signed-in person is a captain, newest first: so a captain
 * who lands on Your leagues (or anywhere else) can get back to their draft.
 */
export async function captainDrafts(email: string | null | undefined): Promise<CaptainDraft[]> {
  const login = email?.trim().toLowerCase();
  if (!login) return [];
  const db = createAdminClient();
  // Their player records: by contact email, or the stand-in login of a captain with no email
  const standIn = login.match(/^player-([0-9a-f-]{36})@/)?.[1];
  const playerIds = standIn
    ? [standIn]
    : ((await db.from("player_contacts").select("player_id").ilike("email", login).returns<{ player_id: string }[]>()).data ?? []).map(
        (r) => r.player_id,
      );
  if (!playerIds.length) return [];
  const { data } = await db
    .from("teams")
    .select(
      "id, name, captain_player_id, seasons!teams_season_id_fkey(slug, name, status, archived_at, is_historical, created_at, leagues(slug, name))",
    )
    .in("captain_player_id", playerIds)
    .returns<
      {
        id: string;
        name: string | null;
        captain_player_id: string;
        players: { first_name: string } | null;
        seasons: {
          slug: string;
          name: string;
          status: string;
          archived_at: string | null;
          is_historical: boolean;
          created_at: string;
          leagues: { slug: string; name: string } | null;
        } | null;
      }[]
    >();
  return (data ?? [])
    .filter((t) => t.seasons && t.seasons.leagues && !t.seasons.archived_at && !t.seasons.is_historical)
    .sort((a, b) => b.seasons!.created_at.localeCompare(a.seasons!.created_at))
    .map((t) => ({
      league: t.seasons!.leagues!.slug,
      leagueName: t.seasons!.leagues!.name,
      season: t.seasons!.slug,
      seasonName: t.seasons!.name,
      // Unnamed teams show as "Team <first name>", like on the board
      teamName: t.name ?? (t.players ? `Team ${t.players.first_name}` : "your team"),
      status: t.seasons!.status,
    }));
}
