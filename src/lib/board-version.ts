import "server-only";
import { boardFingerprint } from "./board-fingerprint";
import { createAdminClient } from "./supabase/server";

type SeasonRow = Parameters<typeof boardFingerprint>[0];
type PickRow = Parameters<typeof boardFingerprint>[1][number];
type TeamRow = Parameters<typeof boardFingerprint>[2][number];

/**
 * The live draft's fingerprint, straight from the database (see boardFingerprint): one request (the
 * season with its picks and teams). null when the database didn't answer, so nobody caches a wrong
 * answer; "" for a season that doesn't exist.
 */
export async function boardVersion(seasonId: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return "";
  const { data, error } = await createAdminClient()
    .from("seasons")
    .select(
      "*, picks!picks_season_id_fkey(overall, player_id, current_team_id), teams!teams_season_id_fkey(id, name, captain_player_id, draft_slot)",
    )
    .eq("id", seasonId)
    .maybeSingle<NonNullable<SeasonRow> & { picks: PickRow[]; teams: TeamRow[] }>();
  if (error) return null;
  if (!data) return "";
  const { picks, teams, ...season } = data;
  return boardFingerprint(season as SeasonRow, picks ?? [], teams ?? []);
}
