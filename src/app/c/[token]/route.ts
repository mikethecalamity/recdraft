import { NextResponse, type NextRequest } from "next/server";
import { captainLoginEmail } from "@/lib/captain-login";
import { isSiteAdmin } from "@/lib/site-admin";
import { siteOrigin } from "@/lib/site-url";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * A captain's permanent link. Until the season is archived it logs the captain in
 * (a fresh one-time login made and used right here) and opens the season's board,
 * whatever stage it's in. After that it just opens the board to look back on.
 */
export async function GET(_: NextRequest, { params }: RouteContext<"/c/[token]">) {
  const { token } = await params;
  const origin = await siteOrigin();
  const home = NextResponse.redirect(new URL("/?link=invalid", origin));
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return home;

  const db = createAdminClient();
  // seasons!teams_season_id_fkey: seasons.champion_team_id is a second link between the two tables
  const { data: link } = await db
    .from("captain_links")
    .select("team_id, captain_player_id, teams(captain_player_id, seasons!teams_season_id_fkey(slug, archived_at, leagues(slug)))")
    .eq("token", token)
    .maybeSingle<{
      team_id: string;
      captain_player_id: string;
      teams: { captain_player_id: string; seasons: { slug: string; archived_at: string | null; leagues: { slug: string } } } | null;
    }>();
  const season = link?.teams?.seasons;
  // Unknown, or the team has a different captain now
  if (!link || !season || link.teams!.captain_player_id !== link.captain_player_id) return home;
  const board = NextResponse.redirect(new URL(`/${season.leagues.slug}/${season.slug}`, origin));
  if (season.archived_at) return board; // archived: just look back

  const { data: contact } = await db
    .from("player_contacts")
    .select("email")
    .eq("player_id", link.captain_player_id)
    .maybeSingle<{ email: string | null }>();
  // No email on file: they log in as a stand-in address (never mailed)
  const email = captainLoginEmail(link.captain_player_id, contact?.email);

  const supabase = await createClient();
  const {
    data: { user: current },
  } = await supabase.auth.getUser();
  if (current?.email?.toLowerCase() === email) return board; // already logged in as them

  // A captain link never logs anyone in to an admin's account: admins log in themselves
  const admin = db.auth.admin;
  await admin.createUser({ email, email_confirm: true }); // first-time captains (already-exists is fine)
  const { data: generated, error } = await admin.generateLink({ type: "magiclink", email });
  if (error || !generated?.properties?.hashed_token) return board;
  const { count: adminOf } = await db
    .from("league_admins")
    .select("league_id", { count: "exact", head: true })
    .eq("user_id", generated.user.id);
  if (adminOf || (await isSiteAdmin(generated.user))) {
    return NextResponse.redirect(new URL("/admin/login?captain=1", origin));
  }
  const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: generated.properties.hashed_token, type: "magiclink" });
  return verifyError ? home : board;
}
