"use server";

import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { refresh } from "next/cache";
import { availablePlayers, buildPickOrder, currentSlot, lastUndoablePick, validatePick } from "@/lib/draft";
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

  // This team's priority list drops players it can no longer take (e.g. its Setter spots are full)
  const after = [...picks, { overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId }];
  const stillOk = new Set(availablePlayers(data.setup, after, slot.teamId));
  const { data: listed } = await db.from("priority_lists").select("player_id, rank").eq("team_id", slot.teamId).order("rank").returns<{ player_id: string; rank: number }[]>();
  // Taken players stay (crossed out); ones this team can't take anymore come off
  const drafted = new Set(after.map((p) => p.playerId));
  const keep = (listed ?? []).filter((l) => stillOk.has(l.player_id) || drafted.has(l.player_id)).map((l) => l.player_id);
  if (listed && keep.length !== listed.length) {
    await db.from("priority_lists").delete().eq("team_id", slot.teamId);
    if (keep.length) await db.from("priority_lists").insert(keep.map((player_id, i) => ({ team_id: slot.teamId, player_id, rank: i + 1 })));
  }

  // Last pick in: the draft is complete
  if (!currentSlot(order, after)) {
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
  if (season.archived_at) return { error: "This season is archived (read-only)." };
  if (!data.teams.some((t) => t.id === teamId)) return { error: "Team not found." };

  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.userId) return { error: "Log in to rename your team." };
  if (!viewer.isAdmin && !viewer.captainOf.includes(teamId)) return { error: "Only this team's captain can rename it." };
  // Once locked, only admins can still change names (until the season is archived)
  if (season.status === "locked" && !viewer.isAdmin) return { error: "The draft is locked. Ask a league admin to change the name." };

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

/** For the admin's "Send login links" pop-up: who to send to, checked as an admin. */
async function captainsForLinks(leagueSlug: string, seasonSlug: string) {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." } as const;
  const viewer = await getViewer(ctx.league.id, ctx.data.teams);
  if (!viewer.isAdmin) return { error: "Only league admins can send login links." } as const;
  const { data: contacts } = await ctx.db
    .from("player_contacts")
    .select("player_id, phone, email")
    .in("player_id", ctx.data.teams.map((t) => t.captain_player_id))
    .returns<{ player_id: string; phone: string | null; email: string | null }[]>();
  const by = new Map((contacts ?? []).map((c) => [c.player_id, c]));
  const origin = (await headers()).get("origin") ?? "";
  return {
    ctx,
    origin,
    captains: ctx.data.teams.map((t) => ({
      teamId: t.id,
      firstName: ctx.data.players.get(t.captain_player_id)?.first_name ?? "",
      email: by.get(t.captain_player_id)?.email?.trim().toLowerCase() || null,
      phone: by.get(t.captain_player_id)?.phone?.trim() || null,
    })),
  };
}

type LinkResult = { teamId: string; error?: string };

/** Emails every captain their login link (through the Supabase email setup). */
export async function emailCaptainLinks(leagueSlug: string, seasonSlug: string): Promise<{ error?: string; results?: LinkResult[] }> {
  const r = await captainsForLinks(leagueSlug, seasonSlug);
  if ("error" in r) return { error: r.error };
  const auth = createStatelessClient(supabaseUrl(), supabasePublishableKey(), { auth: { persistSession: false } }).auth;
  const results: LinkResult[] = [];
  for (const c of r.captains) {
    if (!c.email) {
      results.push({ teamId: c.teamId, error: "No email on file" });
      continue;
    }
    const { error } = await auth.signInWithOtp({
      email: c.email,
      options: { shouldCreateUser: true, emailRedirectTo: `${r.origin}/${leagueSlug}/${seasonSlug}` },
    });
    results.push({
      teamId: c.teamId,
      error: !error
        ? undefined
        : error.status === 429
          ? "Too many emails right now; try again soon"
          : /not authorized/i.test(error.message)
            ? "Email setup (SMTP) needed to reach this address"
            : "Couldn't send",
    });
  }
  return { results };
}

/**
 * Personal login links for texting captains from the admin's own phone.
 * Each link logs that captain straight in (once; it expires like email links do).
 */
export async function captainTextLinks(leagueSlug: string, seasonSlug: string): Promise<{ error?: string; links?: { teamId: string; link?: string; error?: string }[] }> {
  const r = await captainsForLinks(leagueSlug, seasonSlug);
  if ("error" in r) return { error: r.error };
  const admin = createAdminClient().auth.admin;
  const next = encodeURIComponent(`/${leagueSlug}/${seasonSlug}`);
  const links: { teamId: string; link?: string; error?: string }[] = [];
  for (const c of r.captains) {
    if (!c.phone || !c.email) {
      links.push({ teamId: c.teamId, error: !c.phone ? "No phone on file" : "No email on file" });
      continue;
    }
    // Login links need an account: make one for first-time captains (already-exists errors are fine)
    await admin.createUser({ email: c.email, email_confirm: true });
    const { data, error } = await admin.generateLink({ type: "magiclink", email: c.email });
    const hash = data?.properties?.hashed_token;
    links.push(
      error || !hash
        ? { teamId: c.teamId, error: "Couldn't make a link" }
        : { teamId: c.teamId, link: `${r.origin}/auth/confirm?token_hash=${hash}&type=magiclink&next=${next}` },
    );
  }
  return { links };
}
