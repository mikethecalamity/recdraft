import "server-only";
import { boardFingerprint } from "./board-fingerprint";
import { createAdminClient } from "./supabase/server";

/** The live draft's fingerprint, straight from the database (see boardFingerprint). */
export async function boardVersion(seasonId: string): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return "";
  const db = createAdminClient();
  const [{ data: season }, { data: picks }, { data: teams }] = await Promise.all([
    db
      .from("seasons")
      .select("status, clock_deadline, clock_paused_ms, pending_deal, archived_at, pick_seconds")
      .eq("id", seasonId)
      .maybeSingle<Parameters<typeof boardFingerprint>[0]>(),
    db
      .from("picks")
      .select("overall, player_id, current_team_id")
      .eq("season_id", seasonId)
      .returns<Parameters<typeof boardFingerprint>[1]>(),
    db
      .from("teams")
      .select("id, name, captain_player_id, draft_slot")
      .eq("season_id", seasonId)
      .returns<Parameters<typeof boardFingerprint>[2]>(),
  ]);
  return boardFingerprint(season ?? null, picks ?? [], teams ?? []);
}
