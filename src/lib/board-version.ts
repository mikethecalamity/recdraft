import "server-only";
import { createAdminClient } from "./supabase/server";

/**
 * A tiny fingerprint of a live draft (picks, trades, the clock, team names): boards check it every
 * few seconds and only reload when it changes. Says nothing about the season beyond "changed or not".
 */
export async function boardVersion(seasonId: string): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return "";
  const db = createAdminClient();
  const [{ data: season }, { data: picks }, { data: teams }, { data: trades }] = await Promise.all([
    db
      .from("seasons")
      .select("status, clock_deadline, clock_paused_ms, pending_deal, archived_at")
      .eq("id", seasonId)
      .maybeSingle<Record<string, unknown>>(),
    db
      .from("picks")
      .select("overall, player_id, current_team_id")
      .eq("season_id", seasonId)
      .order("overall")
      .returns<Record<string, unknown>[]>(),
    db.from("teams").select("id, name, captain_player_id").eq("season_id", seasonId).order("id").returns<Record<string, unknown>[]>(),
    db.from("trades").select("id, status").eq("season_id", seasonId).order("id").returns<Record<string, unknown>[]>(),
  ]);
  const text = JSON.stringify([season, picks, teams, trades]);
  // FNV-1a: short and quick (only compared with the last one)
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
