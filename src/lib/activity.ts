import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";
import { createAdminClient } from "./supabase/server";

/**
 * Activity log: who's using a league and when (captain logins, picks, trades, mock drafts,
 * admin actions, board views). Best effort: logging never slows a request or breaks it,
 * since the write happens after the response (and fails quietly, e.g. before the migration runs).
 */
export type ActorType = "public" | "captain" | "admin" | "guest";

export interface ActivityEvent {
  leagueId: string;
  seasonId?: string | null;
  kind: string;
  actorType?: ActorType;
  /** Who, in words: "Team Joe (Joe Castellano)", an admin's email, "Guest mock link" */
  actorLabel?: string | null;
  userId?: string | null;
  /** The captain's player id, so the Activity page can show their name */
  actorPlayerId?: string | null;
  detail?: Record<string, unknown>;
  /** Skip if the same kind came from the same IP for this season within this many minutes (for views) */
  dedupeMinutes?: number;
}

async function requestInfo() {
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "").split(",")[0].trim() || null;
    const dec = (v: string | null) => (v ? decodeURIComponent(v) : null);
    // Vercel's rough location for the IP
    const place =
      [dec(h.get("x-vercel-ip-city")), h.get("x-vercel-ip-country-region"), h.get("x-vercel-ip-country")].filter(Boolean).join(", ") ||
      null;
    return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null, place };
  } catch {
    return { ip: null, userAgent: null, place: null };
  }
}

export async function logActivity(e: ActivityEvent) {
  const info = await requestInfo();
  const run = async () => {
    try {
      const db = createAdminClient();
      if (e.dedupeMinutes && info.ip && e.seasonId) {
        const since = new Date(Date.now() - e.dedupeMinutes * 60_000).toISOString();
        const { data } = await db
          .from("activity_log")
          .select("id")
          .eq("season_id", e.seasonId)
          .eq("kind", e.kind)
          .eq("ip", info.ip)
          .gte("at", since)
          .limit(1);
        if (data?.length) return;
      }
      await db.from("activity_log").insert({
        league_id: e.leagueId,
        season_id: e.seasonId ?? null,
        kind: e.kind,
        actor_type: e.actorType ?? "public",
        actor_label: e.actorLabel ?? null,
        user_id: e.userId ?? null,
        ip: info.ip,
        user_agent: info.userAgent,
        place: info.place,
        detail: e.actorPlayerId ? { ...e.detail, actor_player_id: e.actorPlayerId } : (e.detail ?? null),
      });
    } catch {}
  };
  try {
    after(run);
  } catch {
    await run();
  }
}

/** What each kind of event is called on the Activity page */
export const ACTIVITY_KINDS: Record<string, string> = {
  board_view: "Viewed the board",
  captain_login: "Captain signed in",
  admin_login: "Admin signed in",
  pick: "Made a pick",
  queue_update: "Changed their queue",
  team_rename: "Renamed a team",
  trade_proposed: "Proposed a trade",
  trade_answered: "Answered a trade",
  trade_reviewed: "Reviewed a trade",
  captain_mock_saved: "Saved their mock draft",
  guest_mock_opened: "Opened a mock draft link",
  guest_mock_saved: "Saved the league mock draft (link)",
  draft_started: "Started the draft",
  draft_locked: "Locked the results",
  captain_links_sent: "Sent captain links",
};
