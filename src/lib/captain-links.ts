import "server-only";
import { randomBytes } from "node:crypto";
import type { createAdminClient } from "./supabase/server";

type Db = ReturnType<typeof createAdminClient>;

/**
 * Each team's permanent captain link token, made the first time it's needed.
 * A new captain on the team gets a new token (the old link stops working).
 */
export async function captainLinkTokens(db: Db, teams: { id: string; captain_player_id: string }[]): Promise<Map<string, string>> {
  const tokens = new Map<string, string>();
  if (!teams.length) return tokens;
  const { data } = await db
    .from("captain_links")
    .select("team_id, captain_player_id, token")
    .in(
      "team_id",
      teams.map((t) => t.id),
    )
    .returns<{ team_id: string; captain_player_id: string; token: string }[]>();
  const existing = new Map((data ?? []).map((r) => [r.team_id, r]));
  const fresh: { team_id: string; captain_player_id: string; token: string; created_at: string }[] = [];
  for (const t of teams) {
    const row = existing.get(t.id);
    if (row && row.captain_player_id === t.captain_player_id) tokens.set(t.id, row.token);
    else {
      const token = randomBytes(18).toString("base64url");
      fresh.push({ team_id: t.id, captain_player_id: t.captain_player_id, token, created_at: new Date().toISOString() });
      tokens.set(t.id, token);
    }
  }
  if (fresh.length) await db.from("captain_links").upsert(fresh);
  return tokens;
}

export const captainLinkUrl = (origin: string, token: string) => `${origin}/c/${token}`;
