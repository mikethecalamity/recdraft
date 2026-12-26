import { after, NextResponse, type NextRequest } from "next/server";
import { logActivity } from "@/lib/activity";
import { captainLoginEmail } from "@/lib/captain-login";
import { settingsSiteAdmins } from "@/lib/site-admin-settings";
import { siteOrigin } from "@/lib/site-url";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * A captain's permanent link. Until the season is archived it logs the captain in
 * (a fresh one-time login made and used right here) and opens the season's board,
 * whatever stage it's in. After that it just opens the board to look back on.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/c/[token]">) {
  const { token } = await params;
  const origin = await siteOrigin();
  const home = NextResponse.redirect(new URL("/?link=invalid", origin));
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return home;
  // Only a link someone opened, not one a page loads as a picture (as in /auth/confirm)
  if ((request.headers.get("sec-fetch-dest") ?? "document") !== "document") return home;

  const db = createAdminClient();
  // seasons!teams_season_id_fkey: seasons.champion_team_id is a second link between the two tables
  const { data: link } = await db
    .from("captain_links")
    .select(
      "team_id, captain_player_id, teams(name, captain_player_id, seasons!teams_season_id_fkey(id, league_id, slug, archived_at, leagues(slug)))",
    )
    .eq("token", token)
    .maybeSingle<{
      team_id: string;
      captain_player_id: string;
      teams: {
        name: string | null;
        captain_player_id: string;
        seasons: { id: string; league_id: string; slug: string; archived_at: string | null; leagues: { slug: string } };
      } | null;
    }>();
  const season = link?.teams?.seasons;
  // Unknown, or the team has a different captain now
  if (!link || !season || link.teams!.captain_player_id !== link.captain_player_id) return home;
  const board = NextResponse.redirect(new URL(`/${season.leagues.slug}/${season.slug}`, origin));
  // Their name (for the activity log) and email (to log in as), at the same time
  const [{ data: who }, { data: contact }] = await Promise.all([
    db
      .from("players")
      .select("first_name, last_name")
      .eq("id", link.captain_player_id)
      .maybeSingle<{ first_name: string; last_name: string }>(),
    db.from("player_contacts").select("email").eq("player_id", link.captain_player_id).maybeSingle<{ email: string | null }>(),
  ]);
  // Activity log: who opened their captain link, and when (after the answer, so it doesn't slow the login)
  after(() =>
    logActivity({
      leagueId: season.league_id,
      seasonId: season.id,
      kind: "captain_login",
      actorType: "captain",
      actorPlayerId: link.captain_player_id,
      actorLabel: `${link.teams!.name ?? (who ? `Team ${who.first_name}` : "A team")}${who ? ` (${who.first_name} ${who.last_name})` : ""}`,
      dedupeMinutes: 5,
    }),
  );
  if (season.archived_at) return board; // archived: just look back

  // No email on file: they log in as a stand-in address (never mailed)
  const email = captainLoginEmail(link.captain_player_id, contact?.email);

  const supabase = await createClient();
  // Checked from their session token, without a trip to Supabase
  const { data: claims } = await supabase.auth.getClaims();
  const currentEmail = typeof claims?.claims?.email === "string" ? claims.claims.email.toLowerCase() : null;
  if (currentEmail === email) return board; // already logged in as them

  // A captain link never logs anyone in to an admin's account: admins log in themselves. The checks that need only
  // the email start now, while the login link is made (Promise.resolve calls .then, which is what sends each query: they start right away).
  const countOnly = { count: "exact", head: true } as const;
  const byEmail = (e: string) =>
    Promise.all([
      Promise.resolve(db.from("league_invites").select("league_id", countOnly).eq("email", e)),
      Promise.resolve(db.from("site_admins").select("email", countOnly).eq("email", e)),
    ]);
  const early = byEmail(email.toLowerCase());
  const admin = db.auth.admin;
  // Returning captains already have an account: go straight to the login link (one call instead of two)
  let { data: generated, error } = await admin.generateLink({ type: "magiclink", email });
  if (error || !generated?.properties?.hashed_token) {
    await admin.createUser({ email, email_confirm: true }); // first-time captains
    ({ data: generated, error } = await admin.generateLink({ type: "magiclink", email }));
  }
  if (error || !generated?.properties?.hashed_token) return board;
  // Admins, site admins (even mid-setup), and anyone with a pending admin invite (opening /admin would claim it).
  // A failed lookup counts as an admin.
  const loginEmail = (generated.user.email ?? email).toLowerCase();
  const [adminRows, ...byEmailChecks] = await Promise.all([
    db.from("league_admins").select("league_id", countOnly).eq("user_id", generated.user.id),
    early,
    // Only if the account's email isn't the one checked above
    loginEmail === email.toLowerCase() ? Promise.resolve(null) : byEmail(loginEmail),
  ]);
  const checks = [adminRows, ...byEmailChecks.flatMap((c) => c ?? [])];
  if (settingsSiteAdmins().includes(loginEmail) || checks.some((c) => c.error || c.count)) {
    return NextResponse.redirect(new URL("/admin/login?captain=1", origin));
  }
  const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: generated.properties.hashed_token, type: "magiclink" });
  return verifyError ? home : board;
}
