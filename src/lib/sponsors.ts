import type { SupabaseClient } from "@supabase/supabase-js";
import { photoUrl } from "./photos";
import type { SponsorTile } from "./sponsor-tile";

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

/**
 * The sponsors to show: a season's own list when it has one turned on,
 * otherwise the league's.
 */
export async function loadSponsors(db: Db, leagueId: string, season?: { id: string; own_sponsors: boolean } | null): Promise<SponsorRow[]> {
  let q = db.from("sponsors").select("*").eq("league_id", leagueId);
  q = season?.own_sponsors ? q.eq("season_id", season.id) : q.is("season_id", null);
  const { data } = await q.order("sort_order").order("created_at").returns<SponsorRow[]>();
  return data ?? [];
}
