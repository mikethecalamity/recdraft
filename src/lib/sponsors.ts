import type { SupabaseClient } from "@supabase/supabase-js";
import { photoUrl } from "./photos";
import type { SponsorTile } from "./sponsor-tile";
import type { SponsorsMode } from "./types";

export interface SponsorRow {
  id: string;
  league_id: string;
  season_id: string | null;
  name: string;
  link_url: string | null;
  logo_path: string;
  tile: SponsorTile;
  sort_order: number;
}

/** What a page shows for one sponsor */
export interface Sponsor {
  id: string;
  name: string;
  url: string | null;
  logoUrl: string;
  tile: SponsorTile;
}

export const toSponsor = (r: SponsorRow): Sponsor => ({
  id: r.id,
  name: r.name,
  url: r.link_url,
  logoUrl: photoUrl(r.logo_path)!,
  tile: r.tile,
});

type Db = SupabaseClient;

/** A season's sponsor setting (older rows only have own_sponsors) */
export const sponsorsModeOf = (season: { own_sponsors: boolean; sponsors_mode?: SponsorsMode | null }): SponsorsMode =>
  season.sponsors_mode ?? (season.own_sponsors ? "own" : "league");

/**
 * The sponsors to show: the league's; or for a season, by its setting: none, the league's,
 * the league's then the season's own, or only the season's own.
 */
export async function loadSponsors(
  db: Db,
  leagueId: string,
  season?: { id: string; own_sponsors: boolean; sponsors_mode?: SponsorsMode | null } | null,
): Promise<SponsorRow[]> {
  const mode = season ? sponsorsModeOf(season) : "league";
  const list = async (seasonId: string | null) => {
    let q = db.from("sponsors").select("*").eq("league_id", leagueId);
    q = seasonId ? q.eq("season_id", seasonId) : q.is("season_id", null);
    const { data } = await q.order("sort_order").order("created_at").returns<SponsorRow[]>();
    return data ?? [];
  };
  if (mode === "none") return [];
  if (mode === "own") return list(season!.id);
  if (mode === "add") {
    const [league, own] = await Promise.all([list(null), list(season!.id)]);
    return [...league, ...own];
  }
  return list(null);
}

/** Just the season's own list (what its sponsors editor shows) */
export const loadSeasonOwnSponsors = (db: Db, leagueId: string, seasonId: string) =>
  loadSponsors(db, leagueId, { id: seasonId, own_sponsors: true, sponsors_mode: "own" });
