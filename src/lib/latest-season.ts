import "server-only";
import { compareSeasons } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { Season } from "@/lib/types";

/**
 * A league's latest public, locked season (newest by its dates; archived ones count), for embeds that
 * always show the latest rosters. Nothing for private leagues, or until a season is locked.
 */
export async function latestLockedSeason(leagueSlug: string): Promise<{ league: string; season: string } | null> {
  const db = createAdminClient();
  const { data: league } = await db
    .from("leagues")
    .select("id, slug, is_private")
    .eq("slug", leagueSlug)
    .maybeSingle<{ id: string; slug: string; is_private: boolean }>();
  if (!league || league.is_private) return null;
  const { data: seasons } = await db
    .from("seasons")
    .select("*")
    .eq("league_id", league.id)
    .eq("status", "locked")
    .eq("is_private", false)
    .returns<Season[]>();
  const latest = [...(seasons ?? [])].sort(compareSeasons).at(-1);
  return latest ? { league: league.slug, season: latest.slug } : null;
}
