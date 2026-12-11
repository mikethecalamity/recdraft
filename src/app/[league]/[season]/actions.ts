"use server";

import { refresh } from "next/cache";
import { buildPickOrder, currentSlot, lastUndoablePick, validatePick } from "@/lib/draft";
import { loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";
import { getViewer } from "@/lib/viewer";

type Result = { error?: string };

async function loadForPick(leagueSlug: string, seasonSlug: string) {
  // Writes go through the server key after the checks below
  const db = createAdminClient();
  const { data: league } = await db.from("leagues").select("*").eq("slug", leagueSlug).maybeSingle<League>();
  if (!league) return null;
  const { data: season } = await db
    .from("seasons")
    .select("*")
    .eq("league_id", league.id)
    .eq("slug", seasonSlug)
    .maybeSingle<Season>();
  if (!season) return null;
  const data = await loadSeasonData(db, season);
  const picks = data.picks.map((p) => ({ overall: p.overall, round: p.round, teamId: p.team_id, playerId: p.player_id }));
  const order = buildPickOrder(data.setup);
  return { db, league, season, data, picks, order };
}

/**
 * Makes the pick for the team on the clock. Allowed for that team's captain,
 * or for any league admin. The draft engine checks turn and position limits,
 * and the database's unique constraints stop two picks landing at once.
 */
export async function makePick(leagueSlug: string, seasonSlug: string, playerId: string): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { db, league, season, data, picks, order } = ctx;
  if (season.status !== "drafting") return { error: "The draft isn't running." };

  const slot = currentSlot(order, picks);
  if (!slot) return { error: "The draft is complete." };

  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.userId) return { error: "Log in to make picks." };
  if (!viewer.isAdmin && !viewer.captainOf.includes(slot.teamId)) {
    return { error: viewer.captainOf.length ? "It isn't your turn yet." : "Only the captain on the clock can make this pick." };
  }

  const check = validatePick(data.setup, order, picks, slot.teamId, playerId);
  if (!check.ok) return { error: check.error };

  const { error } = await db.from("picks").insert({
    season_id: season.id,
    team_id: slot.teamId,
    current_team_id: slot.teamId,
    round: slot.round,
    overall: slot.overall,
    player_id: playerId,
    made_by: viewer.userId,
  });
  if (error) {
    refresh();
    return { error: error.code === "23505" ? "That pick was just made by someone else. The board has been updated." : "Couldn't save the pick." };
  }

  // Last pick in: the draft is complete
  if (!currentSlot(order, [...picks, { overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId }])) {
    await db.from("seasons").update({ status: "complete" }).eq("id", season.id);
  }
  refresh();
  return {};
}

/** Admins: take back the most recent pick (never a captain or package-deal spot). */
export async function undoLastPick(leagueSlug: string, seasonSlug: string): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { db, league, season, data, picks, order } = ctx;
  if (season.status !== "drafting" && season.status !== "complete") return { error: "The draft isn't running." };

  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.isAdmin) return { error: "Only league admins can undo picks." };

  const last = lastUndoablePick(order, picks);
  if (!last) return { error: "There's no pick to undo." };
  const { error } = await db.from("picks").delete().eq("season_id", season.id).eq("overall", last.overall);
  if (error) return { error: "Couldn't undo the pick." };
  if (season.status === "complete") await db.from("seasons").update({ status: "drafting" }).eq("id", season.id);
  refresh();
  return {};
}

/** Renames a team (blank = back to "Team <captain>"). Admins any team; captains their own. */
export async function renameTeam(leagueSlug: string, seasonSlug: string, teamId: string, name: string): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { db, league, season, data } = ctx;
  if (season.status === "locked" || season.archived_at) return { error: "This season is read-only." };
  if (!data.teams.some((t) => t.id === teamId)) return { error: "Team not found." };

  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.userId) return { error: "Log in to rename your team." };
  if (!viewer.isAdmin && !viewer.captainOf.includes(teamId)) return { error: "Only this team's captain can rename it." };

  const clean = name.trim().slice(0, 40);
  const { error } = await db.from("teams").update({ name: clean || null }).eq("id", teamId).eq("season_id", season.id);
  if (error) return { error: "Couldn't rename the team." };
  refresh();
  return {};
}

/** Saves a captain's private priority list (ranked player ids, best first). */
export async function savePriorityList(leagueSlug: string, seasonSlug: string, teamId: string, playerIds: string[]): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { db, league, season, data } = ctx;
  if (season.status === "locked" || season.archived_at) return { error: "This season is finished." };
  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.captainOf.includes(teamId)) return { error: "Only this team's captain can change its list." };

  const roster = new Set(data.roster.map((r) => r.player_id));
  const ids = [...new Set(playerIds)].filter((id) => roster.has(id)).slice(0, 300);
  const { error: clearError } = await db.from("priority_lists").delete().eq("team_id", teamId);
  if (clearError) return { error: "Couldn't save your list." };
  if (ids.length) {
    const { error } = await db.from("priority_lists").insert(ids.map((player_id, i) => ({ team_id: teamId, player_id, rank: i + 1 })));
    if (error) return { error: "Couldn't save your list." };
  }
  return {};
}
