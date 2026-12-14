import "server-only";
import type { Metadata } from "next";
import { photoUrl } from "./photos";
import { createAdminClient, createClient } from "./supabase/server";

/**
 * Browser tab title "RecDraft - <League> - <Season> - <page>" (the layout adds
 * "RecDraft - "). Names come from the database, as the visitor is allowed to see
 * them: a private season someone can't see just isn't named. Link previews (texts, chats) show
 * the season's logo (or the league's), not whatever big picture is on the page, like a sponsor.
 */
export async function leagueTitle(
  params: Promise<{ league: string; season?: string; player?: string }>,
  ...page: string[]
): Promise<Metadata> {
  const { league: leagueSlug, season: seasonSlug, player: playerSlug } = await params;
  const supabase = await createClient();
  const { data: league } = await supabase
    .from("leagues")
    .select("id, name, logo_path")
    .eq("slug", leagueSlug)
    .maybeSingle<{ id: string; name: string; logo_path: string | null }>();
  let logo = league?.logo_path ?? null;
  const parts: string[] = [league?.name ?? leagueSlug];
  if (league && seasonSlug) {
    const { data: season } = await supabase
      .from("seasons")
      .select("name, logo_path")
      .eq("league_id", league.id)
      .eq("slug", seasonSlug)
      .maybeSingle<{ name: string; logo_path: string | null }>();
    if (season) parts.push(season.name);
    if (season?.logo_path) logo = season.logo_path;
  }
  if (league && playerSlug) {
    const { data: player } = await supabase
      .from("players")
      .select("first_name, last_name")
      .eq("league_id", league.id)
      .eq("slug", playerSlug)
      .maybeSingle<{ first_name: string; last_name: string }>();
    if (player) parts.push(`${player.first_name} ${player.last_name}`.trim());
  }
  const title = [...parts, ...page].join(" - ");
  const image = photoUrl(logo);
  return {
    title,
    ...(image && {
      openGraph: {
        title: `RecDraft - ${title}`,
        description: "Live draft boards for recreational leagues.",
        images: [{ url: image, alt: `${league?.name ?? ""} logo` }],
      },
      twitter: { card: "summary", images: [image] },
    }),
  };
}

/**
 * Title and link preview for a private link (share board, mock drafts) to a season: the league and
 * season names and the season's logo (or the league's). Whoever has the link may see these.
 */
export async function seasonLinkTitle(
  lookup: { table: "season_share_links" | "personal_mocks" | "mock_drafts" | "mock_draft_links"; column: "token" | "view_token" },
  token: string,
  ...page: string[]
): Promise<Metadata> {
  const base: Metadata = { title: page.join(" - "), robots: { index: false, follow: false } };
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return base;
  const db = createAdminClient();
  const { data: row } = await db.from(lookup.table).select("season_id").eq(lookup.column, token).maybeSingle<{ season_id: string }>();
  if (!row) return base;
  const { data: season } = await db
    .from("seasons")
    .select("name, logo_path, leagues(name, logo_path)")
    .eq("id", row.season_id)
    .maybeSingle<{ name: string; logo_path: string | null; leagues: { name: string; logo_path: string | null } | null }>();
  if (!season?.leagues) return base;
  const title = [season.leagues.name, season.name, ...page].join(" - ");
  const image = photoUrl(season.logo_path ?? season.leagues.logo_path);
  return {
    ...base,
    title,
    ...(image && {
      openGraph: {
        title: `RecDraft - ${title}`,
        description: "Live draft boards for recreational leagues.",
        images: [{ url: image, alt: `${season.leagues.name} logo` }],
      },
      twitter: { card: "summary", images: [image] },
    }),
  };
}
