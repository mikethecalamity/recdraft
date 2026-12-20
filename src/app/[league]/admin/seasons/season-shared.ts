import "server-only";

import { contactRules, type ContactRules } from "@/lib/contact-rules";
import { requireLeagueAdmin } from "@/lib/auth";
import { loadSeason, loadSeasonData, playerName } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import { type Season } from "@/lib/types";

export type Ctx = {
  seasonId: string;
  leagueId: string;
  rounds: number;
  teamCount: number;
  status: string;
  captainOnTeam: boolean;
  archived: boolean;
  contactRules: ContactRules;
};

export async function seasonCtx(leagueSlug: string, seasonSlug: string): Promise<Ctx> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const s = await loadSeason(supabase, league.id, seasonSlug);
  return {
    seasonId: s.id,
    leagueId: league.id,
    rounds: s.rounds,
    teamCount: s.team_count,
    status: s.status,
    captainOnTeam: s.captain_on_team,
    archived: !!s.archived_at,
    contactRules: contactRules(league),
  };
}

/** The season's data with the server key (for package-deal checks). */
export async function seasonData(seasonId: string) {
  const db = createAdminClient();
  const { data: season } = await db.from("seasons").select("*").eq("id", seasonId).single<Season>();
  return loadSeasonData(db, season!);
}

/** Player and position names, for readable messages. */
export function namesOf(data: Awaited<ReturnType<typeof loadSeasonData>>): Record<string, string> {
  return {
    ...Object.fromEntries([...data.players.values()].map((p) => [p.id, playerName(p)])),
    ...Object.fromEntries(data.positions.map((p) => [p.id, p.name])),
  };
}
