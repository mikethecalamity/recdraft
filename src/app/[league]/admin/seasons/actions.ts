"use server";

import { contactRules, missingContact, needsText, type ContactRules } from "@/lib/contact-rules";
import { TEAM_COLORS } from "@/lib/roster-sheet";
import { newToken } from "@/lib/token";
import { accountFullName } from "@/lib/account-name";
import { shareTokenOf } from "@/lib/board-data";
import { parseTradeApproval, tradeApprovalOf } from "@/lib/trade-approval";
import { logActivity, logAdminAction } from "@/lib/activity";
import { diffSettings, type Change } from "@/lib/setting-changes";
import { seasonSettingsView } from "@/lib/settings-view";

import { tooSimilarTeamName } from "@/lib/team-names";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireLeagueAdmin, requireUser } from "@/lib/auth";
import type { Placement } from "@/lib/board-edit";
import { RESERVED_SEASON_SLUGS } from "@/lib/reserved";
import {
  buildPickOrder,
  dealGroup,
  dealGroupProblem,
  initialLockedPicks,
  pickRangeProblem,
  shuffleDraftSlotsWithin,
  slugify,
  validateSeasonSetup,
} from "@/lib/draft";
import { PICK_SECONDS, TIMER_OFF } from "@/lib/clock";
import { leagueSender, mockLinkEmail, sendEmail } from "@/lib/email";
import { type MockPick } from "@/lib/mock";
import { saveLeagueMock } from "@/lib/mock-editor-data";
import { linkOrigin } from "@/lib/site-url";
import { fillForcedPicks } from "@/lib/auto-fill";
import { sendText, textingStatus, toE164 } from "@/lib/sms";
import { captainContactProblems, defaultTeamNamesById, loadSeason, loadSeasonData, playerName, seasonProblems } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { CountMode, DraftFormat, FormState, OrderMode, Season } from "@/lib/types";
import { cleanUrl } from "@/lib/url";

/** Month/year selects ("9" + "2026") → "2026-09-01", or null when blank. */
function monthField(formData: FormData, name: string): { date: string | null } | { error: string } {
  const month = Number(formData.get(`${name}_month`));
  const yearRaw = String(formData.get(`${name}_year`) ?? "").trim();
  if (!month && !yearRaw) return { date: null };
  const year = Number(yearRaw);
  if (!month || !Number.isInteger(year) || year < 1990 || year > 2100) return { error: "Pick both a month and a year." };
  return { date: `${year}-${String(month).padStart(2, "0")}-01` };
}

function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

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

/** Checks a player into (or out of) the season, with their position for it. */
export async function setRosterPlayer(
  leagueSlug: string,
  seasonSlug: string,
  playerId: string,
  included: boolean,
  positionId: string | null,
): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (season.status !== "setup") return { error: "The draft has started. Reset it to change the roster." };

  const db = createAdminClient();
  const { data: player } = await db
    .from("players")
    .select("id, is_active, first_name, last_name")
    .eq("id", playerId)
    .eq("league_id", league.id)
    .maybeSingle<{ id: string; is_active: boolean; first_name: string; last_name: string }>();
  if (!player) return { error: "Player not found." };
  // For Activity: checked in or not, and at which position, before and after
  const { data: was } = await db
    .from("season_players")
    .select("position_id")
    .eq("season_id", season.id)
    .eq("player_id", playerId)
    .maybeSingle<{ position_id: string | null }>();
  const state = async (on: boolean, pos: string | null) => {
    if (!on) return "Not checked in";
    if (!pos) return "Checked in";
    const { data: p } = await db.from("positions").select("name").eq("id", pos).maybeSingle<{ name: string }>();
    return p ? `Checked in (${p.name})` : "Checked in";
  };
  const logRoster = async () =>
    logAdminAction(league, user, "roster_edited", {
      seasonId: season.id,
      dedupeMinutes: 10,
      changes: diffSettings(
        { [`${player.first_name} ${player.last_name}`.trim()]: await state(!!was, was?.position_id ?? null) },
        { [`${player.first_name} ${player.last_name}`.trim()]: await state(included, included ? positionId : null) },
      ),
    });

  if (!included) {
    const data = await loadSeasonData(supabase, season);
    if (data.setup.settings.captainOnTeam && data.teams.some((t) => t.captain_player_id === playerId)) {
      return { error: "They're a captain this season. Remove them on the Captains page first." };
    }
    if (data.deals.some((d) => d.player_id === playerId) || data.links.some((l) => l.player_id === playerId)) {
      return { error: "They're in a package deal. Remove it first." };
    }
    const { error } = await db.from("season_players").delete().eq("season_id", season.id).eq("player_id", playerId);
    if (error) return { error: "Couldn't update the roster." };
    await logRoster();
    return {};
  }

  // Already on the roster (e.g. changing their position) is fine; new check-ins must be active
  const onRoster = await db.from("season_players").select("player_id").eq("season_id", season.id).eq("player_id", playerId).maybeSingle();
  if (!player.is_active && !onRoster.data) return { error: "They're inactive. Mark them active on the Players page first." };

  const { data: contact } = await db.from("player_contacts").select("phone, email").eq("player_id", playerId).maybeSingle();
  const missing = missingContact(contactRules(league), "player", contact);
  if (missing.length) return { error: `Add ${needsText(missing)} on the Players page before checking them in.` };

  if (positionId) {
    const { data: pos } = await db.from("positions").select("id").eq("id", positionId).eq("league_id", league.id).maybeSingle();
    if (!pos) return { error: "Unknown position." };
  }
  const { error } = await db.from("season_players").upsert({ season_id: season.id, player_id: playerId, position_id: positionId });
  if (error) return { error: "Couldn't update the roster." };
  await logRoster();
  return {};
}

type Ctx = {
  seasonId: string;
  leagueId: string;
  rounds: number;
  teamCount: number;
  status: string;
  captainOnTeam: boolean;
  archived: boolean;
  contactRules: ContactRules;
};

async function seasonCtx(leagueSlug: string, seasonSlug: string): Promise<Ctx> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const s = await loadSeason(supabase, league.id, seasonSlug);
  return {
    seasonId: s.id,
    leagueId: league.id,
    rounds: s.rounds,
    teamCount: s.team_count,
    status: s.status,
    captainOnTeam: s.captain_on_team,
    archived: !!s.archived_at,
    contactRules: contactRules(league),
  };
}

/** The season's data with the server key (for package-deal checks). */
async function seasonData(seasonId: string) {
  const db = createAdminClient();
  const { data: season } = await db.from("seasons").select("*").eq("id", seasonId).single<Season>();
  return loadSeasonData(db, season!);
}

/** Player and position names, for readable messages. */
function namesOf(data: Awaited<ReturnType<typeof loadSeasonData>>): Record<string, string> {
  return {
    ...Object.fromEntries([...data.players.values()].map((p) => [p.id, playerName(p)])),
    ...Object.fromEntries(data.positions.map((p) => [p.id, p.name])),
  };
}

/**
 * Players paired with each other join a captain's team: their package deals become
 * captain deals (each needs a round, picked on the Captains page).
 */
async function moveIntoCaptainDeals(seasonId: string, teamId: string, groupIds: string[], dealIds: string[]) {
  const db = createAdminClient();
  const ids = groupIds.join(",");
  await db.from("season_links").delete().eq("season_id", seasonId).or(`player_id.in.(${ids}),partner_id.in.(${ids})`);
  if (dealIds.length) {
    await db.from("package_deals").upsert(
      dealIds.map((player_id) => ({ team_id: teamId, player_id, round: null })),
      { ignoreDuplicates: true },
    );
  }
}

async function onRoster(seasonId: string, playerId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from("season_players")
    .select("player_id")
    .eq("season_id", seasonId)
    .eq("player_id", playerId)
    .maybeSingle();
  return !!data;
}

async function playerInLeague(leagueId: string, playerId: string) {
  const { data } = await createAdminClient()
    .from("players")
    .select("id, first_name")
    .eq("id", playerId)
    .eq("league_id", leagueId)
    .maybeSingle<{ id: string; first_name: string }>();
  return data;
}

function roundOk(round: number | null, rounds: number): boolean {
  return round === null || (Number.isInteger(round) && round >= 1 && round <= rounds);
}

/** Adds a captain (new team) or changes a team's captain, locked round or name. */
/** A captain's allowed picks in the draft order (e.g. 1–4); nulls mean no limit. */
export async function savePickRange(
  leagueSlug: string,
  seasonSlug: string,
  teamId: string,
  min: number | null,
  max: number | null,
): Promise<{ error?: string }> {
  const ctx = await seasonCtx(leagueSlug, seasonSlug);
  if (ctx.archived) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (ctx.status !== "setup") return { error: "The draft has started. Reset it to change pick ranges." };
  const data = await seasonData(ctx.seasonId);
  const n = data.teams.length;
  const ok = (v: number | null) => v === null || (Number.isInteger(v) && v >= 1 && v <= ctx.teamCount);
  if (!ok(min) || !ok(max)) return { error: `Picks go from 1 to ${ctx.teamCount}.` };
  if (min !== null && max !== null && min > max) return { error: "The first pick in the range can't come after the last." };
  // Every team still has to fit somewhere in the order
  const ranges = Object.fromEntries(data.teams.map((t) => [t.id, t.id === teamId ? { min, max } : { min: t.pick_min, max: t.pick_max }]));
  if (
    n &&
    !shuffleDraftSlotsWithin(
      data.teams.map((t) => t.id),
      ranges,
    )
  ) {
    return { error: "That range doesn't leave room for the other captains' ranges." };
  }
  const before = await teamState(teamId, ctx.seasonId);
  const { error } = await createAdminClient()
    .from("teams")
    .update({ pick_min: min, pick_max: max })
    .eq("id", teamId)
    .eq("season_id", ctx.seasonId);
  if (error) return { error: "Couldn't save the pick range." };
  refresh();
  const range = (a?: number | null, b?: number | null) => (a == null && b == null ? "No limit" : `Picks ${a ?? 1}–${b ?? ctx.teamCount}`);
  const who = before ? ((await fullNames([before.captain_player_id])).get(before.captain_player_id) ?? "A captain") : "A captain";
  await logAdminAction({ id: ctx.leagueId }, await requireUser(), "captains_edited", {
    seasonId: ctx.seasonId,
    dedupeMinutes: 10,
    changes: diffSettings(
      { [`Pick limit (${who})`]: range(before?.pick_min, before?.pick_max) },
      { [`Pick limit (${who})`]: range(min, max) },
    ),
  });
  return {};
}

type TeamState = {
  captain_player_id: string;
  captain_round: number | null;
  name: string | null;
  pick_min?: number | null;
  pick_max?: number | null;
};

/** "Jamie Rivera" for each player id (for Activity) */
async function fullNames(ids: string[]): Promise<Map<string, string>> {
  const { data } = await createAdminClient()
    .from("players")
    .select("id, first_name, last_name")
    .in("id", [...new Set(ids)])
    .returns<{ id: string; first_name: string; last_name: string }[]>();
  return new Map((data ?? []).map((p) => [p.id, `${p.first_name} ${p.last_name}`.trim()]));
}

async function teamState(teamId: string | undefined, seasonId: string): Promise<TeamState | null> {
  if (!teamId) return null;
  const { data } = await createAdminClient()
    .from("teams")
    .select("captain_player_id, captain_round, name, pick_min, pick_max")
    .eq("id", teamId)
    .eq("season_id", seasonId)
    .maybeSingle<TeamState>();
  return data;
}

const roundLabel = (r: number | null) => (r ? `Round ${r}` : "No round");

/** What changed on one team, for Activity: "Jamie Rivera: Round 1 → Round 5" */
async function captainChanges(before: TeamState | null, after: TeamState | null): Promise<Change[]> {
  const names = await fullNames([before?.captain_player_id, after?.captain_player_id].filter((x): x is string => !!x));
  const nameOf = (id?: string) => (id && names.get(id)) || "Someone";
  if (!after) return before ? [{ label: nameOf(before.captain_player_id), from: "Captain", to: "Removed" }] : [];
  const who = nameOf(after.captain_player_id);
  if (!before)
    return [
      {
        label: who,
        from: "Not a captain",
        to: after.captain_round ? `Captain, ${roundLabel(after.captain_round).toLowerCase()}` : "Captain",
      },
    ];
  const out: Change[] = [];
  if (before.captain_player_id !== after.captain_player_id) out.push({ label: "Captain", from: nameOf(before.captain_player_id), to: who });
  else if (before.captain_round !== after.captain_round)
    out.push({ label: who, from: roundLabel(before.captain_round), to: roundLabel(after.captain_round) });
  if ((before.name ?? "") !== (after.name ?? ""))
    out.push({ label: `Team name (${who})`, from: before.name || "Default", to: after.name || "Default" });
  return out;
}

export async function saveTeam(
  leagueSlug: string,
  seasonSlug: string,
  input: { teamId?: string; captainPlayerId: string; captainRound: number | null; name?: string },
): Promise<{ teamId?: string; name?: string; color?: string; error?: string }> {
  const ctx = await seasonCtx(leagueSlug, seasonSlug);
  if (ctx.archived) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  const db = createAdminClient();

  const renameOnly = ctx.status !== "setup";
  const player = await playerInLeague(ctx.leagueId, input.captainPlayerId);
  if (!player) return { error: "Pick a player." };
  if (!roundOk(input.captainRound, ctx.rounds)) return { error: `Round must be 1–${ctx.rounds}.` };
  // Captains who play are season players: they come from the roster. Coaches can be anyone.
  if (!renameOnly) {
    const { data: c } = await createAdminClient().from("player_contacts").select("phone, email").eq("player_id", player.id).maybeSingle();
    const missing = missingContact(ctx.contactRules, "captain", c);
    if (missing.length)
      return { error: `Add ${needsText(missing)} for ${player.first_name} on the Players page first (this league needs it for captains).` };
  }
  if (!renameOnly && ctx.captainOnTeam && !(await onRoster(ctx.seasonId, player.id))) {
    return { error: "Check them into the Roster first (captains play on their team this season)." };
  }
  // Paired with other players: they come along as this captain's package deals
  let bringAlong: string[] = [];
  if (!renameOnly) {
    const data = await seasonData(ctx.seasonId);
    bringAlong = dealGroup(data.setup, player.id);
    if (bringAlong.length) {
      const existing = data.deals.filter((d) => d.team_id === input.teamId).map((d) => d.player_id);
      const names = namesOf(data);
      const problem = dealGroupProblem(data.setup, [...(ctx.captainOnTeam ? [player.id] : []), ...existing, ...bringAlong], names);
      if (problem) {
        return {
          error: `Their package deals (${bringAlong.map((id) => names[id]).join(", ")}) would join their team, but that's ${problem}.`,
        };
      }
    }
  }
  // No name = "Team <captain's first name>", which follows the captain
  const name = input.name?.trim() || null;
  // Names must be clearly different from the other teams' ("Fuzzy Dice" vs "Fuzzzy Die")
  if (name) {
    const data = await seasonData(ctx.seasonId);
    const own = data.teams.find((t) => t.id === input.teamId);
    const ownDefault = own ? defaultTeamNamesById(data.teams, (id) => data.players.get(id)).get(own.id) : undefined;
    const clash =
      name !== ownDefault &&
      name !== own?.name &&
      tooSimilarTeamName(
        name,
        data.teams.filter((t) => t.id !== input.teamId).map((t) => t.name),
      );
    if (clash) return { error: `"${name}" is too close to "${clash}". Pick a name that's clearly different.` };
  }

  const before = await teamState(input.teamId, ctx.seasonId);
  let newColor: string | undefined;
  if (input.teamId) {
    const update = renameOnly ? { name } : { name, captain_player_id: player.id, captain_round: input.captainRound };
    const { error } = await db.from("teams").update(update).eq("id", input.teamId).eq("season_id", ctx.seasonId);
    if (error) return { error: error.code === "23505" ? "They're already captaining a team." : "Couldn't save." };
  } else {
    if (renameOnly) return { error: "The draft has started. Reset it to add captains." };
    const { count } = await db.from("teams").select("id", { count: "exact", head: true }).eq("season_id", ctx.seasonId);
    if ((count ?? 0) >= ctx.teamCount) {
      return { error: `This season has ${ctx.teamCount} teams, and they all have captains. Change Teams in Draft settings to add more.` };
    }
    // The next roster color no other team has yet
    const { data: used } = await db.from("teams").select("color").eq("season_id", ctx.seasonId).returns<{ color: string | null }[]>();
    const taken = new Set((used ?? []).map((t) => t.color?.toUpperCase()));
    const color = TEAM_COLORS.find((c) => !taken.has(c)) ?? TEAM_COLORS[(count ?? 0) % TEAM_COLORS.length];
    newColor = color;
    const row = { season_id: ctx.seasonId, name, captain_player_id: player.id, captain_round: input.captainRound, color };
    let { data, error } = await db.from("teams").insert(row).select("id").single<{ id: string }>();
    // Before the color column lands
    if (error?.code === "PGRST204") {
      const { color: _color, ...rest } = row;
      void _color;
      ({ data, error } = await db.from("teams").insert(rest).select("id").single<{ id: string }>());
    }
    if (error || !data) return { error: error?.code === "23505" ? "They're already captaining a team." : "Couldn't add the captain." };
    input.teamId = data.id;
  }
  if (bringAlong.length) {
    await moveIntoCaptainDeals(ctx.seasonId, input.teamId, [player.id, ...bringAlong], bringAlong);
    refresh();
  }
  await logAdminAction({ id: ctx.leagueId }, await requireUser(), "captains_edited", {
    seasonId: ctx.seasonId,
    dedupeMinutes: 10,
    changes: await captainChanges(before, await teamState(input.teamId, ctx.seasonId)),
  });
  return { teamId: input.teamId, name: name ?? "", color: newColor };
}

/** A team's header color on the printed rosters (used nowhere else) */
export async function saveTeamColor(leagueSlug: string, seasonSlug: string, teamId: string, color: string): Promise<{ error?: string }> {
  const ctx = await seasonCtx(leagueSlug, seasonSlug);
  if (ctx.archived) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (!/^#[0-9a-f]{6}$/i.test(color)) return { error: "Pick a color." };
  const { error } = await createAdminClient()
    .from("teams")
    .update({ color: color.toUpperCase() })
    .eq("id", teamId)
    .eq("season_id", ctx.seasonId);
  return error ? { error: "Couldn't save the color." } : {};
}

export async function deleteTeam(leagueSlug: string, seasonSlug: string, teamId: string): Promise<{ error?: string }> {
  const ctx = await seasonCtx(leagueSlug, seasonSlug);
  if (ctx.archived) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (ctx.status !== "setup") return { error: "The draft has started. Reset it to remove captains." };
  const before = await teamState(teamId, ctx.seasonId);
  const { error } = await createAdminClient().from("teams").delete().eq("id", teamId).eq("season_id", ctx.seasonId);
  if (error) return { error: "Couldn't remove the captain." };
  await logAdminAction({ id: ctx.leagueId }, await requireUser(), "captains_edited", {
    seasonId: ctx.seasonId,
    dedupeMinutes: 10,
    changes: await captainChanges(before, null),
  });
  return {};
}

/** Adds or updates a package-deal partner on a team (previous partner id lets you swap who it is). */
export async function savePackageDeal(
  leagueSlug: string,
  seasonSlug: string,
  input: { teamId: string; playerId: string; round: number; previousPlayerId?: string },
): Promise<{ error?: string }> {
  const ctx = await seasonCtx(leagueSlug, seasonSlug);
  if (ctx.archived) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (ctx.status !== "setup") return { error: "The draft has started. Reset it to change package deals." };
  if (!(await playerInLeague(ctx.leagueId, input.playerId))) return { error: "Pick a player." };
  if (!roundOk(input.round, ctx.rounds)) return { error: `Round must be 1–${ctx.rounds}.` };
  if (!(await onRoster(ctx.seasonId, input.playerId))) return { error: "Check them into the Roster first." };

  const db = createAdminClient();
  const { data: teams } = await db.from("teams").select("id, captain_player_id").eq("season_id", ctx.seasonId);
  if (!teams?.some((t) => t.id === input.teamId)) return { error: "Team not found." };
  if (teams.some((t) => t.captain_player_id === input.playerId)) return { error: "They're a captain this season." };
  const { data: other } = await db
    .from("package_deals")
    .select("team_id")
    .eq("player_id", input.playerId)
    .in(
      "team_id",
      teams.map((t) => t.id),
    );
  if (other?.some((d) => d.team_id !== input.teamId)) return { error: "They're already in another team's package deal." };

  // Everyone on this captain's deals (and anyone paired with the new player) has to fit on one team
  const data = await seasonData(ctx.seasonId);
  const group = dealGroup(data.setup, input.playerId);
  const captain = teams.find((t) => t.id === input.teamId)!.captain_player_id;
  const existing = data.deals
    .filter((d) => d.team_id === input.teamId && d.player_id !== input.previousPlayerId && d.player_id !== input.playerId)
    .map((d) => d.player_id);
  const names = namesOf(data);
  const problem = dealGroupProblem(data.setup, [...(ctx.captainOnTeam ? [captain] : []), ...existing, input.playerId, ...group], names);
  if (problem) return { error: `That's too many package deals for one team: ${problem}.` };

  if (input.previousPlayerId && input.previousPlayerId !== input.playerId) {
    await db.from("package_deals").delete().eq("team_id", input.teamId).eq("player_id", input.previousPlayerId);
  }
  const { error } = await db.from("package_deals").upsert({ team_id: input.teamId, player_id: input.playerId, round: input.round });
  if (error) return { error: "Couldn't save the package deal." };
  // Players they were paired with come along too (rounds still to pick)
  if (group.length) {
    await moveIntoCaptainDeals(ctx.seasonId, input.teamId, [input.playerId, ...group], group);
    refresh();
  }
  return {};
}

export async function removePackageDeal(
  leagueSlug: string,
  seasonSlug: string,
  teamId: string,
  playerId: string,
): Promise<{ error?: string }> {
  const ctx = await seasonCtx(leagueSlug, seasonSlug);
  if (ctx.archived) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (ctx.status !== "setup") return { error: "The draft has started. Reset it to change package deals." };
  const db = createAdminClient();
  const { data: team } = await db.from("teams").select("id").eq("id", teamId).eq("season_id", ctx.seasonId).maybeSingle();
  if (!team) return { error: "Team not found." };
  const { error } = await db.from("package_deals").delete().eq("team_id", teamId).eq("player_id", playerId);
  return error ? { error: "Couldn't remove it." } : {};
}

/**
 * Replaces this season's roster with another season's players (at the
 * positions they had then). Captains on their own team and package-deal
 * partners stay checked in.
 */
/** Unchecks everyone on the roster except captains who play and package-deal partners. */
export async function clearRoster(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (season.status !== "setup") return { error: "The draft has started. Reset it to change the roster." };
  const data = await loadSeasonData(supabase, season);
  const keep = new Set([
    ...data.deals.map((d) => d.player_id),
    ...data.links.map((l) => l.player_id),
    ...data.teams.flatMap((t) => (season.captain_on_team ? [t.captain_player_id] : [])),
  ]);
  const remove = data.roster.map((r) => r.player_id).filter((id) => !keep.has(id));
  if (!remove.length) return {};
  const { error } = await createAdminClient().from("season_players").delete().eq("season_id", season.id).in("player_id", remove);
  if (error) return { error: "Couldn't clear the roster." };
  await logAdminAction(league, user, "roster_edited", {
    seasonId: season.id,
    changes: [{ label: "Roster", from: `${data.roster.length} checked in`, to: `${data.roster.length - remove.length} checked in` }],
  });
  refresh();
  return {};
}

export async function fillRoster(
  leagueSlug: string,
  seasonSlug: string,
  fromSeasonId: string,
): Promise<{ error?: string; count?: number; skipped?: number; inactive?: number }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (season.status !== "setup") return { error: "The draft has started. Reset it to change the roster." };

  const db = createAdminClient();
  const { data: from } = await db.from("seasons").select("id").eq("id", fromSeasonId).eq("league_id", league.id).maybeSingle();
  if (!from || fromSeasonId === season.id) return { error: "Pick another season from this league." };

  const data = await loadSeasonData(supabase, season);
  const keep = new Set([
    ...data.deals.map((d) => d.player_id),
    ...data.links.map((l) => l.player_id),
    ...(season.captain_on_team ? data.teams.map((t) => t.captain_player_id) : []),
  ]);

  const { data: source } = await db
    .from("season_players")
    .select("player_id, position_id")
    .eq("season_id", fromSeasonId)
    .returns<{ player_id: string; position_id: string | null }[]>();
  if (!source?.length) return { error: "That season has no players checked in." };

  // Only players with the contact info the league needs can be checked in
  const { data: contacts } = await db
    .from("player_contacts")
    .select("player_id, phone, email")
    .in(
      "player_id",
      source.map((r) => r.player_id),
    )
    .returns<{ player_id: string; phone: string | null; email: string | null }[]>();
  const rules = contactRules(league);
  const byPlayer = new Map((contacts ?? []).map((c) => [c.player_id, c]));
  const reachable = new Set(source.map((r) => r.player_id).filter((id) => !missingContact(rules, "player", byPlayer.get(id)).length));
  // Inactive players stay behind (unless they're this season's captain or package deal)
  const { data: inactiveRows } = await db
    .from("players")
    .select("id")
    .eq("league_id", league.id)
    .eq("is_active", false)
    .returns<{ id: string }[]>();
  const inactiveIds = new Set((inactiveRows ?? []).map((p) => p.id));
  const isInactive = (id: string) => inactiveIds.has(id) && !keep.has(id);
  const inactive = source.filter((r) => isInactive(r.player_id)).length;
  const skipped = source.filter((r) => !isInactive(r.player_id) && !reachable.has(r.player_id)).length;
  const usable = source.filter((r) => reachable.has(r.player_id) && !isInactive(r.player_id));
  if (!usable.length) return { error: "Nobody from that season is active with a phone number on file." };

  const remove = data.roster.filter((r) => !keep.has(r.player_id)).map((r) => r.player_id);
  if (remove.length) {
    const { error } = await db.from("season_players").delete().eq("season_id", season.id).in("player_id", remove);
    if (error) return { error: "Couldn't clear the roster." };
  }
  const keptPositions = new Map(data.roster.filter((r) => keep.has(r.player_id)).map((r) => [r.player_id, r.position_id]));
  const rows = usable.map((r) => ({
    season_id: season.id,
    player_id: r.player_id,
    // Captains/partners already set up this season keep their current position if they have one
    position_id: keptPositions.get(r.player_id) ?? r.position_id,
  }));
  const { error } = await db.from("season_players").upsert(rows);
  if (error) return { error: "Couldn't fill the roster." };
  refresh();
  return { count: new Set([...rows.map((r) => r.player_id), ...keep]).size, skipped, inactive };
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

/**
 * Saves the league's mock draft (everyone sees it on the board once saved).
 * Admins can change it until the season is locked; before the draft, the season
 * setup has to be sorted out first.
 */
export async function saveMockDraft(
  leagueSlug: string,
  seasonSlug: string,
  order: string[],
  picks: MockPick[],
): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "The season is locked, so its mock draft is final." };
  const data = await loadSeasonData(supabase, season);
  if (season.status === "setup") {
    const problems = seasonProblems(data);
    if (problems.length) return { error: `Fix the season setup first: ${problems[0]}` };
  }
  const r = await saveLeagueMock(createAdminClient(), data, order, picks, user.id);
  if (!r.error) {
    refresh();
    await logActivity({
      leagueId: league.id,
      seasonId: season.id,
      kind: "league_mock_saved",
      actorType: "admin",
      actorLabel: user.email ?? null,
      userId: user.id,
      dedupeMinutes: 10,
    });
  }
  return r;
}

/**
 * Shares making the league's mock draft: a permanent link (/m/<token>) emailed
 * to someone (typed in, or a player from the league). One per season.
 */
export async function shareMockDraft(
  leagueSlug: string,
  seasonSlug: string,
  input: { email?: string; phone?: string; playerId?: string; byEmail: boolean; byText: boolean },
): Promise<{ error?: string; link?: string; emailed?: string; texted?: string; emailError?: string; textError?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status !== "setup" || season.archived_at) return { error: "Mock drafts can only be shared before the draft starts." };
  const db = createAdminClient();
  let email = (input.email ?? "").trim().toLowerCase();
  let phone = (input.phone ?? "").trim();
  let name: string | null = null;
  if (input.playerId) {
    const { data: player } = await db
      .from("players")
      .select("first_name, last_name, player_contacts(email, phone)")
      .eq("id", input.playerId)
      .eq("league_id", league.id)
      .maybeSingle<{ first_name: string; last_name: string; player_contacts: { email: string | null; phone: string | null } | null }>();
    if (!player) return { error: "Player not found." };
    name = `${player.first_name} ${player.last_name}`.trim();
    email = player.player_contacts?.email?.trim().toLowerCase() ?? "";
    phone = player.player_contacts?.phone?.trim() ?? "";
  }
  const byEmail = input.byEmail && !!email;
  const byText = input.byText && !!phone;
  if (!byEmail && !byText)
    return { error: input.playerId ? `${name} has no ${input.byText ? "phone" : "email"} on file.` : "Enter an email or a phone number." };
  if (byEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email." };
  if (byText) {
    const status = await textingStatus();
    if (!status.ready) return { error: `Texting isn't available yet: ${status.reason}` };
    if (!toE164(phone)) return { error: "That phone number doesn't look right." };
  }

  // They get their own mock, promoted to be the official one (the board shows it as they make it)
  const token = newToken();
  const { data: made, error } = await db
    .from("personal_mocks")
    .insert({
      season_id: season.id,
      token,
      kind: "guest",
      player_id: input.playerId ?? null,
      name: name ?? (email || phone),
      email: email || null,
      phone: phone || null,
      created_by: user.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !made) return { error: "Couldn't share it." };
  await db.from("seasons").update({ official_mock_id: made.id }).eq("id", season.id);
  refresh();

  const link = `${await linkOrigin()}/p/${token}`;
  const first = name?.split(" ")[0] ?? "";
  const result: { link: string; emailed?: string; texted?: string; emailError?: string; textError?: string } = { link };
  if (byEmail) {
    const content = mockLinkEmail({ name: first, league: league.name, season: season.name, link });
    const sent = await sendEmail({ from: leagueSender(league), to: email, ...content });
    if (sent.error) result.emailError = sent.error;
    else result.emailed = email;
  }
  if (byText) {
    const hi = first ? `Hi ${first}, you've` : "You've";
    const body = `${league.name} via RecDraft: ${hi} been asked to make the mock draft for the ${season.name} draft: ${link} Reply STOP to opt out.`;
    const sent = await sendText(phone, body);
    if (sent.error) result.textError = sent.error;
    else result.texted = phone;
  }
  // The page switches to "Shared with …" when the admin taps Done
  return result;
}

/** Stops sharing: the guest link no longer works. */
export async function stopSharingMockDraft(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await createAdminClient().from("mock_draft_links").delete().eq("season_id", season.id);
  if (error) return { error: "Couldn't stop sharing." };
  refresh();
  return {};
}

export async function deleteMockDraft(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await supabase.from("mock_drafts").delete().eq("season_id", season.id).is("team_id", null);
  if (error) return { error: "Couldn't delete the mock draft." };
  redirect(`/${league.slug}/admin/seasons/${season.slug}`);
}

/**
 * Add or remove a package deal between two regular players (stored both ways):
 * before a draft starts, or any time for an imported season. Deals with a captain
 * go through savePackageDeal instead (they need a round).
 */
export async function setSeasonLink(
  leagueSlug: string,
  seasonSlug: string,
  playerId: string,
  partnerId: string,
  linked: boolean,
): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (!season.is_historical && season.status !== "setup") return { error: "The draft has started. Reset it to change package deals." };
  if (playerId === partnerId) return { error: "A player can't be their own package deal." };

  const db = createAdminClient();
  if (linked && !season.is_historical) {
    const data = await loadSeasonData(supabase, season);
    const withCaptain = new Set([...data.teams.map((t) => t.captain_player_id), ...data.deals.map((d) => d.player_id)]);
    if (withCaptain.has(playerId) || withCaptain.has(partnerId)) {
      return { error: "Captains' package deals need a round. Pick the captain in the list to choose one." };
    }
    // The joined-up group has to fit on one team
    const group = [...new Set([playerId, partnerId, ...dealGroup(data.setup, playerId), ...dealGroup(data.setup, partnerId)])];
    const problem = dealGroupProblem(data.setup, group, namesOf(data));
    if (problem) return { error: `That package deal can't fit on one team: ${problem}.` };
  }
  const { data: onRoster } = await db
    .from("season_players")
    .select("player_id")
    .eq("season_id", season.id)
    .in("player_id", [playerId, partnerId])
    .returns<{ player_id: string }[]>();
  if ((onRoster ?? []).length !== 2) return { error: "Both players have to be in this season." };

  const rows = [
    { season_id: season.id, player_id: playerId, partner_id: partnerId },
    { season_id: season.id, player_id: partnerId, partner_id: playerId },
  ];
  const { error } = linked
    ? await db.from("season_links").upsert(rows, { ignoreDuplicates: true })
    : await db
        .from("season_links")
        .delete()
        .eq("season_id", season.id)
        .or(`and(player_id.eq.${playerId},partner_id.eq.${partnerId}),and(player_id.eq.${partnerId},partner_id.eq.${playerId})`);
  return error ? { error: "Couldn't save the package deal." } : {};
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

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ---- Personal mock drafts (people who aren't captains, and admins' own) ----

/**
 * Invites someone to make their own private mock draft: a personal link (/p/<token>) emailed or
 * texted to them (a league player, or a name with an email or phone).
 */
export async function invitePersonalMock(
  leagueSlug: string,
  seasonSlug: string,
  input: { playerId?: string; name?: string; email?: string; phone?: string; byEmail: boolean; byText: boolean },
): Promise<{ error?: string; link?: string; emailed?: string; texted?: string; emailError?: string; textError?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const db = createAdminClient();
  let name = (input.name ?? "").trim();
  let email = (input.email ?? "").trim().toLowerCase();
  let phone = (input.phone ?? "").trim();
  if (input.playerId) {
    const { data: player } = await db
      .from("players")
      .select("first_name, last_name, player_contacts(email, phone)")
      .eq("id", input.playerId)
      .eq("league_id", league.id)
      .maybeSingle<{ first_name: string; last_name: string; player_contacts: { email: string | null; phone: string | null } | null }>();
    if (!player) return { error: "Player not found." };
    name = `${player.first_name} ${player.last_name}`.trim();
    email = player.player_contacts?.email?.trim().toLowerCase() ?? "";
    phone = player.player_contacts?.phone?.trim() ?? "";
  }
  if (!name) return { error: "Enter their name." };
  const byEmail = input.byEmail && !!email;
  const byText = input.byText && !!phone;
  if (!byEmail && !byText)
    return { error: input.playerId ? `${name} has no ${input.byText ? "phone" : "email"} on file.` : "Enter an email or a phone number." };
  if (byEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email." };
  if (byText) {
    const status = await textingStatus();
    if (!status.ready) return { error: `Texting isn't available yet: ${status.reason}` };
    if (!toE164(phone)) return { error: "That phone number doesn't look right." };
  }
  // Inviting the same player again reuses their link
  const { data: existing } = input.playerId
    ? await db
        .from("personal_mocks")
        .select("token")
        .eq("season_id", season.id)
        .eq("player_id", input.playerId)
        .eq("kind", "guest")
        .maybeSingle<{ token: string }>()
    : { data: null };
  const token = existing?.token ?? newToken();
  if (!existing) {
    const { error } = await db.from("personal_mocks").insert({
      season_id: season.id,
      token,
      kind: "guest",
      player_id: input.playerId ?? null,
      name,
      email: email || null,
      phone: phone || null,
      created_by: user.id,
    });
    if (error) return { error: "Couldn't make the invite." };
  }
  const result = await sendPersonalLink(league, season, { token, name, email, phone }, byEmail, byText);
  await logAdminAction(league, user, "own_mock_invited", { seasonId: season.id, detail: { name } });
  refresh();
  return result;
}

/** Emails and/or texts someone their personal mock draft link */
async function sendPersonalLink(
  league: { name: string; slug: string },
  season: { name: string },
  row: { token: string; name: string; email: string; phone: string },
  byEmail: boolean,
  byText: boolean,
) {
  const { token, name, email, phone } = row;
  const link = `${await linkOrigin()}/p/${token}`;
  const first = name.split(" ")[0];
  // The editable link goes out only by email or text, never back to the page
  const result: { emailed?: string; texted?: string; emailError?: string; textError?: string } = {};
  if (byEmail) {
    const subject = `Make your own mock draft: ${league.name} ${season.name}`;
    const text = `Hi ${first}!\n\nYou're invited to make your own mock draft for the ${league.name} ${season.name} draft. Put players where you think they'll go. Only you and the league admins see it, and you can change it until the draft is locked.\n\n${link}`;
    const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717"><p style="font-size:22px;font-weight:800;margin:0 0 24px">${escapeHtml(league.name)}</p><h1 style="font-size:20px;margin:0 0 12px">Hi ${escapeHtml(first)}! Make your own ${escapeHtml(season.name)} mock draft</h1><p style="font-size:15px;line-height:1.5;margin:0 0 24px">Put players where you think they'll go. Only you and the league admins see it, and you can change it until the draft is locked.</p><p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Make my mock draft</a></p><p style="font-size:13px;line-height:1.5;color:#737373;margin:0">This link is just for you, so keep it to yourself. Sent by RecDraft for ${escapeHtml(league.name)}.</p></div>`;
    const sent = await sendEmail({ from: leagueSender(league), to: email, subject, text, html });
    if (sent.error) result.emailError = sent.error;
    else result.emailed = email;
  }
  if (byText) {
    const body = `${league.name} via RecDraft: Hi ${first}, you're invited to make your own mock draft for the ${season.name} draft: ${link} Reply STOP to opt out.`;
    const sent = await sendText(phone, body);
    if (sent.error) result.textError = sent.error;
    else result.texted = phone;
  }
  return result;
}

/** An admin's own mock draft (made the first time), then off to it. */
export async function openMyOwnMock(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const db = createAdminClient();
  const { data: mine } = await db
    .from("personal_mocks")
    .select("token")
    .eq("season_id", season.id)
    .eq("user_id", user.id)
    .eq("kind", "admin")
    .maybeSingle<{ token: string }>();
  let token = mine?.token;
  if (!token) {
    token = newToken();
    const { error } = await db.from("personal_mocks").insert({
      season_id: season.id,
      token,
      kind: "admin",
      user_id: user.id,
      name: accountFullName(user) ?? user.email ?? "Admin",
      email: user.email ?? null,
      created_by: user.id,
    });
    if (error) return { error: "Couldn't start your mock draft." };
  }
  redirect(`/p/${token}`);
}

/** Removes an invited person's (or an admin's) mock draft; their link stops working. */
export async function removePersonalMock(leagueSlug: string, seasonSlug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await createAdminClient().from("personal_mocks").delete().eq("id", id).eq("season_id", season.id);
  if (error) return { error: "Couldn't remove it." };
  refresh();
  return {};
}

/** A read-only link to share (anyone can open it; its own token, never the editable link) */
export async function personalMockLink(leagueSlug: string, seasonSlug: string, id: string): Promise<{ link?: string; error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const db = createAdminClient();
  const { data } = await db
    .from("personal_mocks")
    .select("view_token")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ view_token: string | null }>();
  if (!data) return { error: "Not found." };
  let token = data.view_token;
  if (!token) {
    token = newToken();
    const { error } = await db.from("personal_mocks").update({ view_token: token }).eq("id", id);
    if (error) return { error: "Couldn't make a link." };
  }
  return { link: `${await linkOrigin()}/v/${token}` };
}

/** Sends an invited person their editable link again (email and/or text, whatever's on file) */
export async function resendPersonalMock(
  leagueSlug: string,
  seasonSlug: string,
  id: string,
): Promise<{ error?: string; emailed?: string; texted?: string; emailError?: string; textError?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const { data: row } = await createAdminClient()
    .from("personal_mocks")
    .select("token, name, email, phone, kind")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ token: string; name: string; email: string | null; phone: string | null; kind: string }>();
  if (!row || row.kind !== "guest") return { error: "Not found." };
  const texting = await textingStatus();
  const byEmail = !!row.email;
  const byText = !!row.phone && texting.ready && !!toE164(row.phone);
  if (!byEmail && !byText) return { error: `There's no email${texting.ready ? " or phone" : ""} on file for ${row.name}.` };
  const result = await sendPersonalLink(
    league,
    season,
    { token: row.token, name: row.name, email: row.email ?? "", phone: row.phone ?? "" },
    byEmail,
    byText,
  );
  await logAdminAction(league, user, "own_mock_invited", { seasonId: season.id, detail: { name: row.name, resent: true } });
  return result;
}

/** Makes someone's own mock the official one (the board shows it, live as they edit it) */
export async function promotePersonalMock(leagueSlug: string, seasonSlug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "The draft is locked." };
  const db = createAdminClient();
  const { data: mock } = await db
    .from("personal_mocks")
    .select("id, name")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ id: string; name: string }>();
  if (!mock) return { error: "Not found." };
  const { error } = await db.from("seasons").update({ official_mock_id: mock.id }).eq("id", season.id);
  if (error) return { error: "Couldn't make it official." };
  await logAdminAction(league, user, "official_mock_set", { seasonId: season.id, detail: { name: mock.name } });
  refresh();
  return {};
}

/** Unsets the official mock (the board shows none until another is picked) */
export async function unsetOfficialMock(leagueSlug: string, seasonSlug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "The draft is locked." };
  const db = createAdminClient();
  const { data: mock } = await db
    .from("personal_mocks")
    .select("name")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ name: string }>();
  const { error } = await db.from("seasons").update({ official_mock_id: null }).eq("id", season.id).eq("official_mock_id", id);
  if (error) return { error: "Couldn't unset it." };
  await logAdminAction(league, user, "official_mock_unset", { seasonId: season.id, detail: { name: mock?.name ?? "" } });
  refresh();
  return {};
}

/** Trusted: an invited person's (or guest's) mock counts fully toward xRank, like a captain's */
export async function setPersonalMockTrusted(
  leagueSlug: string,
  seasonSlug: string,
  id: string,
  trusted: boolean,
): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { data: mock } = await createAdminClient()
    .from("personal_mocks")
    .update({ trusted })
    .eq("id", id)
    .eq("season_id", season.id)
    .select("name")
    .maybeSingle<{ name: string }>();
  if (!mock) return { error: "Not found." };
  await logAdminAction(league, user, "mock_trusted", { seasonId: season.id, detail: { name: mock.name, trusted } });
  refresh();
  return {};
}
