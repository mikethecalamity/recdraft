"use server";

import { escapeHtml } from "./season-logic";
import { newToken } from "@/lib/token";
import { shareTokenOf } from "@/lib/board-data";
import { logAdminAction } from "@/lib/activity";
import { redirect } from "next/navigation";
import { requireLeagueAdmin } from "@/lib/auth";
import { type Placement } from "@/lib/board-edit";
import { buildPickOrder } from "@/lib/draft";
import { leagueSender, sendEmail } from "@/lib/email";
import { linkOrigin } from "@/lib/site-url";
import { loadSeason, loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Saves a rearranged draft (admin drag and drop, during or after the draft). `placement` maps
 * player id → spot (team column in draft order, round) or null for undrafted.
 * Captains and package deals stay where they are.
 */
export async function rearrangeBoard(leagueSlug: string, seasonSlug: string, placement: Placement): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (season.is_historical) return { error: "Imported seasons can't be rearranged here." };
  if (season.status === "setup") return { error: "The draft hasn't started yet." };
  if (season.pending_deal) return { error: "Place the package deal first." };

  const data = await loadSeasonData(supabase, season);
  const order = buildPickOrder(data.setup);
  const teamIds = [...data.teams].sort((a, b) => (a.draft_slot ?? 0) - (b.draft_slot ?? 0)).map((t) => t.id);
  const slotAt = new Map(order.map((s) => [`${s.teamId}:${s.round}`, s]));
  const roster = new Set(data.roster.map((r) => r.player_id));
  const locked = data.picks.filter((p) => p.is_locked);
  const lockedPlayers = new Set(locked.map((p) => p.player_id));
  const lockedSpots = new Set(locked.map((p) => `${p.team_id}:${p.round}`));

  const picks: { team_id: string; round: number; overall: number; player_id: string }[] = [];
  const used = new Set<string>();
  for (const [playerId, spot] of Object.entries(placement)) {
    if (lockedPlayers.has(playerId)) continue; // captains/package deals don't move
    if (!roster.has(playerId)) return { error: "Someone on the board isn't on this season's roster." };
    if (!spot) continue;
    const teamId = teamIds[spot.team];
    const slot = teamId && slotAt.get(`${teamId}:${spot.round}`);
    if (!slot) return { error: "A player was dropped outside the board." };
    const key = `${teamId}:${spot.round}`;
    if (lockedSpots.has(key) || used.has(key)) return { error: "Two players ended up in the same spot." };
    used.add(key);
    picks.push({ team_id: teamId, round: spot.round, overall: slot.overall, player_id: playerId });
  }

  const { error } = await createAdminClient().rpc("rearrange_picks", { p_season: season.id, p_picks: picks });
  if (error) return { error: error.code === "P0001" ? error.message : "Couldn't save the board." };
  // Mid-draft: back to the live board
  redirect(season.status === "drafting" ? `/${league.slug}/${season.slug}` : `/${league.slug}/admin/seasons/${season.slug}`);
}

// ---- Sharing the board (copy link, email it; private seasons get a hard-to-guess link) ----

async function boardLink(leagueSlug: string, seasonSlug: string, fresh = false) {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const origin = await linkOrigin();
  const hidden = league.is_private || season.is_private;
  if (!hidden) return { league, season, user, url: `${origin}/${league.slug}/${season.slug}`, isPrivate: false };
  const db = createAdminClient();
  let token = fresh ? null : await shareTokenOf(season.id);
  if (!token) {
    token = newToken();
    const { error } = await db.from("season_share_links").upsert({ season_id: season.id, token, created_at: new Date().toISOString() });
    if (error) throw new Error("Couldn't make a board link.");
  }
  return { league, season, user, url: `${origin}/b/${token}`, isPrivate: true };
}

/** The link to share: the public board, or a private season's board link (made the first time). */
export async function getBoardLink(leagueSlug: string, seasonSlug: string): Promise<{ url?: string; isPrivate?: boolean; error?: string }> {
  try {
    const { url, isPrivate } = await boardLink(leagueSlug, seasonSlug);
    return { url, isPrivate };
  } catch {
    return { error: "Couldn't make a board link." };
  }
}

/** Private seasons: a new board link; the old one stops working. */
export async function resetBoardLink(leagueSlug: string, seasonSlug: string): Promise<{ url?: string; error?: string }> {
  try {
    const { league, season, user, url } = await boardLink(leagueSlug, seasonSlug, true);
    await logAdminAction(league, user, "board_link_reset", { seasonId: season.id });
    return { url };
  } catch {
    return { error: "Couldn't make a new link." };
  }
}

/** Emails the board link to a list of addresses (comma, space or line separated). */
export async function emailBoardLink(leagueSlug: string, seasonSlug: string, list: string): Promise<{ sent?: number; error?: string }> {
  const emails = [
    ...new Set(
      list
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const bad = emails.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (!emails.length) return { error: "Enter at least one email." };
  if (bad.length) return { error: `Check ${bad.length === 1 ? "this email" : "these emails"}: ${bad.join(", ")}` };
  if (emails.length > 50) return { error: "Send to 50 people at most at a time." };
  let ctx;
  try {
    ctx = await boardLink(leagueSlug, seasonSlug);
  } catch {
    return { error: "Couldn't make a board link." };
  }
  const { league, season, user, url, isPrivate } = ctx;
  const subject = `${league.name}: ${season.name} draft board`;
  const text = `You're invited to follow the ${season.name} draft for ${league.name} on RecDraft.\n\nOpen the board: ${url}\n\n${isPrivate ? "This link is private to the league, so please don't share it publicly.\n\n" : ""}Sent by a league admin. You won't get other emails from RecDraft because of this one.`;
  const html = `<p>You're invited to follow the <strong>${escapeHtml(season.name)}</strong> draft for ${escapeHtml(league.name)} on RecDraft.</p><p><a href="${url}" style="display:inline-block;background:#059669;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Open the draft board</a></p>${isPrivate ? '<p style="color:#666">This link is private to the league, so please don\'t share it publicly.</p>' : ""}<p style="color:#999;font-size:12px">Sent by a league admin. You won't get other emails from RecDraft because of this one.</p>`;
  let sent = 0;
  const failed: string[] = [];
  for (const to of emails) {
    const r = await sendEmail({ from: leagueSender(league), to, subject, text, html });
    if (r.error) failed.push(to);
    else sent++;
  }
  await logAdminAction(league, user, "board_link_sent", { seasonId: season.id, detail: { count: sent } });
  return failed.length ? { sent, error: `Couldn't send to ${failed.join(", ")}.` } : { sent };
}
