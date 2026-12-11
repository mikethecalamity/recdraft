import "server-only";
import type { Metadata } from "next";
import { createClient } from "./supabase/server";

/**
 * Browser tab title "RecDraft - <League> - <Season> - <page>" (the layout adds
 * "RecDraft - "). Names come from the database, as the visitor is allowed to see
 * them: a private season someone can't see just isn't named.
 */
export async function leagueTitle(
  params: Promise<{ league: string; season?: string; player?: string }>,
  ...page: string[]
): Promise<Metadata> {
  const { league: leagueSlug, season: seasonSlug, player: playerSlug } = await params;
  const supabase = await createClient();
  const { data: league } = await supabase
    .from("leagues")
    .select("id, name")
    .eq("slug", leagueSlug)
    .maybeSingle<{ id: string; name: string }>();
  const parts: string[] = [league?.name ?? leagueSlug];
  if (league && seasonSlug) {
    const { data: season } = await supabase
      .from("seasons")
      .select("name")
      .eq("league_id", league.id)
      .eq("slug", seasonSlug)
      .maybeSingle<{ name: string }>();
    if (season) parts.push(season.name);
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
  return { title: [...parts, ...page].join(" - ") };
}
