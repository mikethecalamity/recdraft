"use server";

import { monthField, oneOf } from "./season-logic";
import { contactRules } from "@/lib/contact-rules";
import { parseTradeApproval, tradeApprovalOf } from "@/lib/trade-approval";
import { logActivity, logAdminAction } from "@/lib/activity";
import { diffSettings } from "@/lib/setting-changes";
import { seasonSettingsView } from "@/lib/settings-view";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireLeagueAdmin } from "@/lib/auth";
import { RESERVED_SEASON_SLUGS } from "@/lib/reserved";
import { buildPickOrder, initialLockedPicks, pickRangeProblem, shuffleDraftSlotsWithin, slugify, validateSeasonSetup } from "@/lib/draft";
import { PICK_SECONDS, TIMER_OFF } from "@/lib/clock";
import { fillForcedPicks } from "@/lib/auto-fill";
import { captainContactProblems, loadSeason, loadSeasonData, playerName } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import { type CountMode, type DraftFormat, type FormState, type OrderMode, type Season } from "@/lib/types";
import { cleanUrl } from "@/lib/url";
import { seasonData } from "./season-shared";

export async function createSeason(leagueSlug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league } = await requireLeagueAdmin(leagueSlug);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Give the season a name." };
  const slug = slugify(String(formData.get("slug") || name));
  if (!slug) return { error: "The URL can only use letters, numbers and dashes." };
  if (RESERVED_SEASON_SLUGS.has(slug)) return { error: `"${slug}" is reserved. Try another URL.` };

  const starts = monthField(formData, "starts");
  if ("error" in starts) return { error: `Start: ${starts.error}` };
  const ends = monthField(formData, "ends");
  if ("error" in ends) return { error: `End: ${ends.error}` };
  if (starts.date && ends.date && ends.date < starts.date) return { error: "The season can't end before it starts." };
  const link = cleanUrl(formData.get("link_url"));
  if ("error" in link) return { error: link.error };

  const copyFrom = String(formData.get("copy_from") ?? "") || null;
  const db = createAdminClient();
  const { error } = await db.rpc("create_season", {
    p_league: league.id,
    p_name: name,
    p_slug: slug,
    p_starts_on: starts.date,
    p_ends_on: ends.date,
    p_link_url: link.url,
    p_copy_from: copyFrom,
    p_copy_roster: formData.get("copy_roster") === "on",
  });
  if (error) {
    return {
      error: error.code === "23505" ? `This league already has a season at /${league.slug}/${slug}.` : "Couldn't create the season.",
    };
  }
  // New seasons start private: only league admins see them until made public
  // and with the league's current logo
  // and the league's trade approval
  const fresh = { is_private: true, logo_path: league.logo_path };
  const { error: freshError } = await db
    .from("seasons")
    .update({ ...fresh, trade_approval: tradeApprovalOf(league) })
    .eq("league_id", league.id)
    .eq("slug", slug);
  // Before the trade_approval column exists (migration not applied yet)
  if (freshError?.code === "PGRST204") await db.from("seasons").update(fresh).eq("league_id", league.id).eq("slug", slug);
  redirect(`/${league.slug}/admin/seasons/${slug}`);
}

export async function setSeasonArchived(leagueSlug: string, seasonSlug: string, archived: boolean): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (archived && (season.status === "setup" || season.status === "drafting")) {
    return { error: "Only finished drafts can be archived." };
  }
  // Archiving a finished draft locks it (writes draft history)
  if (archived && season.status === "complete") {
    const { error } = await createAdminClient().rpc("lock_season", { p_season: season.id });
    if (error) return { error: error.code === "P0001" ? error.message : "Couldn't lock the draft." };
  }
  const { error } = await createAdminClient()
    .from("seasons")
    // Unarchiving by hand keeps it out of auto-archive (end month passed)
    .update({ archived_at: archived ? new Date().toISOString() : null, keep_active: !archived })
    .eq("id", season.id);
  if (error) return { error: "Couldn't update the season." };
  refresh();
  return {};
}

export async function saveSeasonSettings(leagueSlug: string, seasonSlug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "The season needs a name." };
  const slug = slugify(String(formData.get("slug") ?? season.slug));
  if (!slug || RESERVED_SEASON_SLUGS.has(slug)) return { error: "Pick a different URL." };
  const starts = monthField(formData, "starts");
  if ("error" in starts) return { error: `Start: ${starts.error}` };
  const ends = monthField(formData, "ends");
  if ("error" in ends) return { error: `End: ${ends.error}` };
  if (starts.date && ends.date && ends.date < starts.date) return { error: "The season can't end before it starts." };
  const link = cleanUrl(formData.get("link_url"));
  if ("error" in link) return { error: link.error };

  const update: Record<string, unknown> = { name, slug, starts_on: starts.date, ends_on: ends.date, link_url: link.url };
  // Trades happen after the draft, so this can change until the season is archived
  const tradeApproval = parseTradeApproval(formData.get("trade_approval"));

  // Draft rules only change before the draft starts
  const draftRulesLocked = season.status !== "setup";
  if (!draftRulesLocked) {
    const rounds = Number(formData.get("rounds"));
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 30) return { error: "Rounds must be between 1 and 30." };
    const teamCount = Number(formData.get("team_count"));
    if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > 64) return { error: "Teams must be between 2 and 64." };
    Object.assign(update, {
      team_count: teamCount,
      rounds,
      format: oneOf<DraftFormat>(formData.get("format"), ["snake", "linear"], "snake"),
      reverse_final_round: formData.get("reverse_final_round") === "on",
      captain_on_team: formData.get("captain_on_team") === "on",
      count_mode: oneOf<CountMode>(formData.get("count_mode"), ["exact", "at_least"], "exact"),
      order_mode: oneOf<OrderMode>(formData.get("order_mode"), ["shuffle", "fixed"], "shuffle"),
      positions_enabled: formData.get("positions_enabled") === "on",
      pick_seconds: [TIMER_OFF, ...PICK_SECONDS].includes(Number(formData.get("pick_seconds")))
        ? Number(formData.get("pick_seconds"))
        : 120,
    });
  }

  const db = createAdminClient();
  // For Activity: position limits before the save, by position name
  const { data: posRows } = await db
    .from("season_position_limits")
    .select("position_id, roster_count, positions(name)")
    .eq("season_id", season.id)
    .returns<{ position_id: string; roster_count: number; positions: { name: string } | null }[]>();
  const posName = new Map((posRows ?? []).map((r) => [r.position_id, r.positions?.name ?? "Position"]));
  const limitsBefore = Object.fromEntries((posRows ?? []).map((r) => [posName.get(r.position_id)!, r.roster_count]));
  let { error } = await db
    .from("seasons")
    .update({ ...update, trade_approval: tradeApproval })
    .eq("id", season.id);
  // Before the trade_approval column exists (migration not applied yet): save the rest
  if (error?.code === "PGRST204") ({ error } = await db.from("seasons").update(update).eq("id", season.id));
  if (error) return { error: error.code === "23505" ? `Another season already uses /${league.slug}/${slug}.` : "Couldn't save." };

  if (!draftRulesLocked) {
    const limits = [...formData.entries()]
      .filter(([k]) => k.startsWith("limit:"))
      .map(([k, v]) => ({ season_id: season.id, position_id: k.slice(6), roster_count: Math.max(0, Math.floor(Number(v) || 0)) }));
    if (limits.length) {
      const { error: limitError } = await db.from("season_position_limits").upsert(limits);
      if (limitError) return { error: "Saved, but the position counts didn't save." };
    }
  }

  const limitsAfter = { ...limitsBefore };
  if (!draftRulesLocked) {
    for (const [k, v] of formData.entries()) {
      if (k.startsWith("limit:") && posName.has(k.slice(6)))
        limitsAfter[posName.get(k.slice(6))!] = Math.max(0, Math.floor(Number(v) || 0));
    }
  }
  await logAdminAction(league, user, "season_settings_saved", {
    seasonId: season.id,
    dedupeMinutes: 10,
    changes: diffSettings(
      seasonSettingsView(season, limitsBefore),
      seasonSettingsView({ ...season, ...update, trade_approval: tradeApproval } as Season, limitsAfter),
    ),
  });
  if (slug !== season.slug) redirect(`/${league.slug}/admin/seasons/${slug}/settings`);
  refresh();
  return { message: draftRulesLocked ? "Saved. Draft rules are locked while the draft is running." : "Saved." };
}

/**
 * Starts the draft, or reshuffles it before the first real pick. Shuffle mode
 * picks a random order; fixed mode uses `order` (team ids, first pick first).
 */
export async function startDraft(leagueSlug: string, seasonSlug: string, order?: string[]): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Unarchive the season first." };
  const data = await loadSeasonData(supabase, season);
  const teamIds = data.teams.map((t) => t.id);

  // Captains who must pick within a range of the order (e.g. 1–4)
  const ranges = Object.fromEntries(data.teams.map((t) => [t.id, { min: t.pick_min, max: t.pick_max }]));
  let slots: Record<string, number>;
  if (order) {
    if (order.length !== teamIds.length || new Set(order).size !== order.length || !order.every((id) => teamIds.includes(id))) {
      return { error: "The order must include every team exactly once." };
    }
    slots = Object.fromEntries(order.map((id, i) => [id, i + 1]));
    const outside = pickRangeProblem(slots, ranges, teamIds.length, (id) => data.teams.find((t) => t.id === id)?.name ?? "A team");
    if (outside) return { error: outside };
  } else {
    const shuffled = shuffleDraftSlotsWithin(teamIds, ranges);
    if (!shuffled) return { error: "The captains' pick ranges can't all fit. Check them on the Captains page." };
    slots = shuffled;
  }

  const setup = { ...data.setup, teams: data.setup.teams.map((t) => ({ ...t, draftSlot: slots[t.id] })) };
  const names = {
    ...Object.fromEntries([...data.players.values()].map((p) => [p.id, playerName(p)])),
    ...Object.fromEntries(data.positions.map((p) => [p.id, p.name])),
  };
  const problems = [
    ...validateSeasonSetup(setup, { starting: true, names }),
    ...(await captainContactProblems(
      supabase,
      data.teams.map((t) => t.captain_player_id),
      data.players,
      contactRules(league),
    )),
  ];
  if (problems.length) return { error: problems[0] };

  const locked = initialLockedPicks(buildPickOrder(setup));
  const { error } = await createAdminClient().rpc("start_draft", {
    p_season: season.id,
    p_slots: Object.entries(slots).map(([team_id, slot]) => ({ team_id, slot })),
    p_locked_picks: locked.map((p) => ({ team_id: p.teamId, round: p.round, overall: p.overall, player_id: p.playerId })),
  });
  if (error) return { error: error.code === "P0001" ? error.message : "Couldn't start the draft." };
  // Spots with only one possible pick fill in right away
  const started = await seasonData(season.id);
  const filled = await fillForcedPicks(
    createAdminClient(),
    started,
    started.picks.map((p) => ({ overall: p.overall, round: p.round, teamId: p.team_id, playerId: p.player_id })),
    null,
  );
  // Private seasons stay private (captains get in through their links). Timer waits for the admin.
  await createAdminClient()
    .from("seasons")
    .update({
      clock_deadline: null,
      clock_paused_ms: null,
      pending_deal: null,
      // Every spot was forced (rare): nothing left to pick
      ...(filled.complete ? { status: "complete" as const } : {}),
    })
    .eq("id", season.id);
  // A fresh draft isn't paused (separately, so this can't hold up the rest)
  await createAdminClient().from("seasons").update({ picks_paused: false }).eq("id", season.id);
  // Just started: go to the board, which offers to send captains their login links
  const { data: me } = await supabase.auth.getUser();
  await logActivity({
    leagueId: league.id,
    seasonId: season.id,
    kind: "draft_started",
    actorType: "admin",
    actorLabel: me.user?.email ?? null,
    userId: me.user?.id,
  });
  if (season.status === "setup") redirect(`/${league.slug}/${season.slug}?links=1`);
  refresh();
  return {};
}

export async function cancelDraft(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  const { error } = await createAdminClient().rpc("cancel_draft", { p_season: season.id });
  if (error) return { error: error.code === "P0001" ? error.message : "Couldn't reset the draft." };
  await createAdminClient().from("seasons").update({ clock_deadline: null, clock_paused_ms: null, pending_deal: null }).eq("id", season.id);
  refresh();
  await logAdminAction(league, user, "draft_reset", { seasonId: season.id });
  return {};
}

/** Locks a finished draft: picks become final and go into each player's draft history. */
export async function lockSeason(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await createAdminClient().rpc("lock_season", { p_season: season.id });
  if (error) return { error: error.code === "P0001" ? error.message : "Couldn't lock the draft." };
  const { data: me } = await supabase.auth.getUser();
  await logActivity({
    leagueId: league.id,
    seasonId: season.id,
    kind: "draft_locked",
    actorType: "admin",
    actorLabel: me.user?.email ?? null,
    userId: me.user?.id,
  });
  refresh();
  return {};
}

/** Unlocks a draft (to fix picks); its draft history is removed until it's locked again. */
export async function unlockSeason(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Unarchive the season before unlocking it." };
  const { error } = await createAdminClient().rpc("unlock_season", { p_season: season.id });
  if (error) return { error: error.code === "P0001" ? error.message : "Couldn't unlock the draft." };
  refresh();
  return {};
}

/** Deletes a season and everything in it (teams, picks, its draft history). Archived seasons can't be deleted. */
export async function deleteSeason(leagueSlug: string, seasonSlug: string, backToLeague = false): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons can't be deleted. Unarchive it first." };
  const { error } = await createAdminClient().from("seasons").delete().eq("id", season.id);
  if (error) return { error: "Couldn't delete the season." };
  const { data: me } = await supabase.auth.getUser();
  if (me.user) await logAdminAction(league, me.user, "season_removed", { detail: { name: season.name } });
  if (backToLeague) redirect(`/${league.slug}/admin`);
  refresh();
  return {};
}

/** Private seasons are only visible to league admins. Before the draft starts, or any time for past seasons. */
export async function setSeasonPrivate(leagueSlug: string, seasonSlug: string, isPrivate: boolean): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  // Past seasons (archived or imported) can be hidden or shown any time
  const past = !!season.archived_at || season.is_historical;
  if (season.status !== "setup" && !past) return { error: "Only seasons that haven't started drafting can change this." };
  // Seasons are only written with the server key (there's no admin update policy on them)
  const { error } = await createAdminClient().from("seasons").update({ is_private: isPrivate }).eq("id", season.id);
  if (error) return { error: "Couldn't save that." };
  refresh();
  await logAdminAction(league, user, "season_visibility", {
    seasonId: season.id,
    changes: diffSettings({ Visibility: season.is_private ? "Private" : "Public" }, { Visibility: isPrivate ? "Private" : "Public" }),
  });
  return {};
}

/** 🏆 The team that won the season (null clears it). Locked seasons only, archived and imported ones included. */
export async function setSeasonChampion(leagueSlug: string, seasonSlug: string, teamId: string | null): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status !== "locked") return { error: "Lock the draft first, then pick the champion." };
  const db = createAdminClient();
  if (teamId) {
    const { data: team } = await db.from("teams").select("id").eq("id", teamId).eq("season_id", season.id).maybeSingle();
    if (!team) return { error: "That team isn't in this season." };
  }
  const { error } = await db.from("seasons").update({ champion_team_id: teamId }).eq("id", season.id);
  if (error)
    return { error: error.code === "PGRST204" ? "Run the latest database update first (db push)." : "Couldn't save the champion." };
  refresh();
  return {};
}
