import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";
import { createAdminClient } from "./supabase/server";
import { clientFromHeaders } from "./device";
import { mergeChanges, type Change } from "./setting-changes";

/**
 * Activity log: who's using a league and when (captain logins, picks, trades, mock drafts,
 * admin actions, board views). Best effort: logging never slows a request or breaks it,
 * since the write happens after the response (and fails quietly, e.g. before the migration runs).
 */
/** "system": RecDraft itself (auto-picks) */
export type ActorType = "public" | "captain" | "admin" | "guest" | "system";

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
  /**
   * Settings changes ("Draft order: Random → Fixed"). Nothing changed = nothing logged. With dedupeMinutes,
   * changes by the same person within the window fold into their earlier row instead of skipping.
   */
  changes?: Change[];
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
    // Browser hints (phone model, OS version) and the screen size the page saved in a cookie
    const screen = h
      .get("cookie")
      ?.match(/(?:^|;\s*)rd_screen=([^;]*)/)?.[1]
      ?.replace(/%7C/gi, "|");
    return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null, place, client: clientFromHeaders(h, screen ?? null) };
  } catch {
    return { ip: null, userAgent: null, place: null, client: null };
  }
}

/** Visits already logged by this server (live boards reload often): skips asking the database again */
const recentVisits = new Map<string, number>();

export async function logActivity(e: ActivityEvent) {
  const info = await requestInfo();
  if (e.changes && !e.changes.length) return;
  // Page views from scripts and bots (no browser) aren't people looking at the board
  if (e.kind === "board_view" && !/Mozilla\//.test(info.userAgent ?? "")) return;
  if (e.dedupeMinutes && !e.changes) {
    const key = `${e.kind}:${e.seasonId ?? e.leagueId}:${e.userId ?? info.ip ?? ""}`;
    const now = Date.now();
    if (now - (recentVisits.get(key) ?? 0) < e.dedupeMinutes * 60_000) return;
    if (recentVisits.size > 5_000) recentVisits.clear();
    recentVisits.set(key, now);
  }
  const run = async () => {
    try {
      const db = createAdminClient();
      if (e.changes && e.dedupeMinutes && e.userId) {
        const since = new Date(Date.now() - e.dedupeMinutes * 60_000).toISOString();
        let q = db.from("activity_log").select("id, detail").eq("kind", e.kind).eq("user_id", e.userId).gte("at", since);
        q = e.seasonId ? q.eq("season_id", e.seasonId) : q.eq("league_id", e.leagueId).is("season_id", null);
        const { data: recent } = await q
          .order("at", { ascending: false })
          .limit(1)
          .maybeSingle<{ id: number; detail: { changes?: Change[] } | null }>();
        if (recent) {
          const changes = mergeChanges(recent.detail?.changes ?? [], e.changes);
          await db
            .from("activity_log")
            .update({ detail: { ...recent.detail, ...e.detail, changes } })
            .eq("id", recent.id);
          return;
        }
      } else if (e.dedupeMinutes && info.ip) {
        const since = new Date(Date.now() - e.dedupeMinutes * 60_000).toISOString();
        let q = db.from("activity_log").select("id").eq("kind", e.kind).eq("ip", info.ip).gte("at", since).limit(1);
        q = e.seasonId ? q.eq("season_id", e.seasonId) : q.eq("league_id", e.leagueId).is("season_id", null);
        const { data } = await q;
        if (data?.length) return;
      }
      const row = {
        league_id: e.leagueId,
        season_id: e.seasonId ?? null,
        kind: e.kind,
        actor_type: e.actorType ?? "public",
        actor_label: e.actorLabel ?? null,
        user_id: e.userId ?? null,
        ip: info.ip,
        user_agent: info.userAgent,
        place: info.place,
        detail:
          e.actorPlayerId || e.changes
            ? {
                ...e.detail,
                ...(e.actorPlayerId ? { actor_player_id: e.actorPlayerId } : {}),
                ...(e.changes ? { changes: e.changes } : {}),
              }
            : (e.detail ?? null),
      };
      const { error } = await db.from("activity_log").insert({ ...row, client: info.client });
      // Before the client column's migration lands
      if (error?.code === "PGRST204") await db.from("activity_log").insert(row);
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
  auto_pick: "Auto-picked",
  queue_update: "Edited their priority list",
  team_rename: "Renamed a team",
  trade_proposed: "Proposed a trade",
  trade_answered: "Answered a trade",
  trade_reviewed: "Reviewed a trade",
  captain_mock_saved: "Edited their own mock draft",
  captain_mock_viewed: "Viewed their own mock draft",
  league_mock_viewed: "Viewed the official mock draft",
  league_mock_saved: "Edited the official mock draft",
  own_mock_opened: "Opened their own mock draft",
  own_mock_saved: "Edited their own mock draft",
  own_mock_invited: "Invited someone to make their own mock draft",
  official_mock_set: "Made a mock draft the official one",
  official_mock_unset: "Unset the official mock draft",
  mock_trusted: "Changed a trusted mock draft",
  guest_mock_opened: "Opened the official mock draft",
  guest_mock_saved: "Edited the official mock draft",
  draft_started: "Started the draft",
  draft_locked: "Locked the results",
  captain_links_sent: "Sent captain links",
  draft_reset: "Reset the draft",
  board_link_sent: "Emailed the board link",
  board_link_reset: "Made a new board link",
  season_settings_saved: "Changed season settings",
  league_settings_saved: "Changed league settings",
  captains_edited: "Changed captains",
  roster_edited: "Changed the roster",
  season_visibility: "Changed season visibility",
  player_added: "Added a player",
  player_edited: "Edited a player",
  player_removed: "Removed a player",
  player_photo: "Changed a player photo",
  players_imported: "Imported players",
  players_merged: "Merged players",
  players_active: "Changed who's active",
  season_removed: "Deleted a season",
};

/** Every change to players (the Activity page's Players filter) */
export const PLAYER_KINDS = [
  "player_added",
  "player_edited",
  "player_removed",
  "player_photo",
  "players_imported",
  "players_merged",
  "players_active",
];

/** Every mock draft event (the Activity page's Mock drafts filter) */
export const MOCK_KINDS = [
  "own_mock_opened",
  "own_mock_saved",
  "own_mock_invited",
  "official_mock_set",
  "official_mock_unset",
  "mock_trusted",
  "captain_mock_saved",
  "captain_mock_viewed",
  "league_mock_viewed",
  "league_mock_saved",
  "guest_mock_opened",
  "guest_mock_saved",
];

/** Who a mock draft link went to: the player's name, else the email or phone it was sent to */
export function mockLinkLabel(link: { name: string | null; email?: string | null; phone?: string | null }): string {
  if (link.name) return `${link.name} (mock draft link)`;
  return link.email || link.phone || "Mock draft link";
}

/** An admin did something on the admin pages. Autosaving editors pass dedupeMinutes so one sitting is one row. */
export async function logAdminAction(
  league: { id: string },
  user: { id: string; email?: string | null },
  kind: string,
  opts: { seasonId?: string; detail?: Record<string, unknown>; dedupeMinutes?: number; changes?: Change[] } = {},
) {
  await logActivity({
    leagueId: league.id,
    seasonId: opts.seasonId ?? null,
    kind,
    actorType: "admin",
    actorLabel: user.email ?? null,
    userId: user.id,
    detail: opts.detail,
    dedupeMinutes: opts.dedupeMinutes,
    changes: opts.changes,
  });
}
