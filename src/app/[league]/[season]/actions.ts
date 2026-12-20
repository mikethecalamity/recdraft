"use server";

import { after as runAfter } from "next/server";
import { newToken } from "@/lib/token";
import { tradeApprovalOf } from "@/lib/trade-approval";
import { tooSimilarTeamName } from "@/lib/team-names";
import { refresh } from "next/cache";
import { captainLinkTokens, captainLinkUrl } from "@/lib/captain-links";
import { fitMock, type MockPick } from "@/lib/mock";
import { linkOrigin } from "@/lib/site-url";
import { adjustedRemaining, PICK_SECONDS, TIMER_OFF } from "@/lib/clock";
import { captainLinkEmail, leagueSender, sendEmail } from "@/lib/email";
import {
  buildPickOrder,
  currentSlot,
  dealGroup,
  lastUndoablePick,
  openRounds,
  STALE_PICK,
  forcedPicks,
  stalePick,
  validatePick,
  validateTrade,
} from "@/lib/draft";
import { defaultTeamNamesById, loadSeasonData, teamsWithCaptain } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { League, PendingDeal, Season } from "@/lib/types";
import { getViewer, type Viewer } from "@/lib/viewer";
import { logActivity } from "@/lib/activity";
import { logAutoPicks } from "@/lib/auto-fill";
import { sendText, textingStatus } from "@/lib/sms";

type Result = { error?: string };

/** Activity log entry for something a captain or admin did on the board */
async function logBoard(
  ctx: { season: Season; data: Awaited<ReturnType<typeof loadSeasonData>> },
  viewer: Viewer,
  kind: string,
  detail?: Record<string, unknown>,
  teamId?: string | null,
) {
  const team = teamId ?? viewer.captainOf[0] ?? null;
  const teamName = team
    ? (ctx.data.teams.find((t) => t.id === team)?.name ??
      defaultTeamNamesById(ctx.data.teams, (id) => ctx.data.players.get(id)).get(team) ??
      null)
    : null;
  const captain = !viewer.isAdmin && viewer.captainOf.length > 0;
  await logActivity({
    leagueId: ctx.season.league_id,
    seasonId: ctx.season.id,
    kind,
    actorType: viewer.isAdmin ? "admin" : captain ? "captain" : "public",
    actorLabel: captain ? (teamName ?? viewer.email) : viewer.email,
    actorPlayerId: captain ? ctx.data.teams.find((t) => t.id === team)?.captain_player_id : null,
    userId: viewer.userId,
    // Queue edits come in bursts (dragging): one entry per 10 minutes is plenty
    dedupeMinutes: kind === "queue_update" ? 10 : kind.endsWith("_mock_viewed") ? 30 : undefined,
    detail: teamName && !captain ? { ...detail, team: teamName } : detail,
  });
}

const playerName = (data: Awaited<ReturnType<typeof loadSeasonData>>, id: string) => {
  const p = data.players.get(id);
  return p ? `${p.first_name} ${p.last_name}` : id;
};

async function loadForPick(leagueSlug: string, seasonSlug: string, opts: { viewer?: boolean } = {}) {
  // Writes go through the server key after the checks below
  const db = createAdminClient();
  // League and season in one trip (picks need to be quick)
  const { data: row } = await db
    .from("seasons")
    .select("*, leagues!inner(*)")
    .eq("slug", seasonSlug)
    .eq("leagues.slug", leagueSlug)
    .maybeSingle<Season & { leagues: League }>();
  if (!row) return null;
  const { leagues: league, ...season } = row;
  // Who's asking, at the same time as the season's data. Picks (opts.viewer) read the lighter way: the teams are
  // read once and shared with the viewer lookup, and only the roster's and captains' players are read.
  const teams = opts.viewer ? teamsWithCaptain(db, season.id) : undefined;
  const [data, viewer] = await Promise.all([
    loadSeasonData(db, season, teams && { teams }),
    teams ? teams.then(({ data: rows }) => getViewer(league.id, rows ?? [])) : Promise.resolve(null),
  ]);
  const picks = data.picks.map((p) => ({
    overall: p.overall,
    round: p.round,
    teamId: p.team_id,
    playerId: p.player_id,
    dealOf: p.deal_of,
  }));
  // No pick order until the draft starts (pre-draft teams have no slot yet); pick actions check the status first
  const started = data.setup.teams.length > 0 && data.setup.teams.every((t) => t.draftSlot != null);
  const order = started ? buildPickOrder(data.setup) : [];
  return { db, league, season, data, picks, order, viewer };
}

type PickContext = NonNullable<Awaited<ReturnType<typeof loadForPick>>>;

/** The database refuses a save when the board isn't what this request read (see migration 20261220110000_picks_check_board) */
const BOARD_CHANGED = "RD409";

/** The board as this request read it: picks, draft order, waiting package deal, status and clock */
function boardRead({ season, data }: PickContext) {
  return {
    status: season.status,
    pending: season.pending_deal?.overall ?? null,
    clock_deadline: season.clock_deadline,
    clock_paused_ms: season.clock_paused_ms,
    picks: data.picks.map((p) => [p.overall, p.player_id]), // loadSeasonData orders them by overall
    slots: Object.fromEntries(data.teams.map((t) => [t.id, t.draft_slot ?? null])),
  };
}

/** Saves picks and the season change in one transaction, only if the board is still as this request read it */
async function savePicks(ctx: PickContext, rows: Record<string, unknown>[], seasonUpdate: Record<string, unknown> | null) {
  const { error } = await ctx.db.rpc("record_picks", {
    p_season: ctx.season.id,
    p_picks: rows,
    p_season_update: seasonUpdate,
    p_expect: boardRead(ctx),
  });
  return error;
}

/**
 * Makes the pick for the team on the clock. Allowed for that team's captain,
 * or for any league admin. The draft engine checks turn and position limits,
 * and the database refuses the save if the board changed since it was read.
 */
export async function makePick(leagueSlug: string, seasonSlug: string, playerId: string, sawOverall?: number | null): Promise<Result> {
  const t0 = Date.now();
  const ctx = await loadForPick(leagueSlug, seasonSlug, { viewer: true });
  const tLoaded = Date.now();
  if (!ctx) return { error: "Season not found." };
  const { season, data, picks, order } = ctx;
  if (season.status !== "drafting") return { error: "The draft isn't running." };

  const slot = currentSlot(order, picks);
  // The screen was showing an earlier pick that's since been made: don't let the tap land on the next one
  if (stalePick(sawOverall, slot)) {
    console.log(`[pick] refused: screen showed #${sawOverall ?? "?"}, #${slot?.overall ?? "none"} is on the clock (${Date.now() - t0}ms)`);
    refresh();
    return { error: STALE_PICK };
  }
  if (!slot) return { error: "The draft is complete." };

  const viewer = ctx.viewer!;
  if (!viewer.userId) return { error: "Log in to make picks." };
  if (!viewer.isAdmin && !viewer.captainOf.includes(slot.teamId)) {
    return { error: viewer.captainOf.length ? "It isn't your turn yet." : "Only the captain on the clock can make this pick." };
  }
  if (season.pending_deal) return { error: "Waiting for the admin to place a package deal." };
  // Paused (stopped at 0:00 after an undo doesn't count)
  if (!viewer.isAdmin && (season.clock_paused_ms || season.picks_paused))
    return { error: "The draft is paused. Try again once it resumes." };

  const check = validatePick(data.setup, order, picks, slot.teamId, playerId);
  if (!check.ok) return { error: check.error };

  // Work out everything the pick brings with it first, then save it all in one step (one transaction), so
  // every screen hears about one change and reloads once
  const mainPick = { overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId };
  const drafted = new Set(picks.map((p) => p.playerId));
  const partners = dealGroup(data.setup, playerId).filter((id) => !drafted.has(id));
  let after = [...picks, mainPick];
  let placed: typeof after = [];
  let forced: typeof after = [];
  let seasonUpdate: Record<string, unknown> | null = null;
  let pending: PendingDeal | null = null;

  // Partners that fill exactly the team's other open spots: nothing to choose, so place them now
  const made = new Set(after.map((p) => p.overall));
  const rest = order.filter((s) => s.teamId === slot.teamId && s.lockedPlayerId == null && !made.has(s.overall));
  if (partners.length && partners.length === rest.length) {
    placed = partners.map((id, i) => ({ overall: rest[i].overall, round: rest[i].round, teamId: slot.teamId, playerId: id }));
    after = [...after, ...placed];
  } else if (partners.length) {
    // Package deal: the draft pauses until an admin places their partners on this team
    pending = {
      team_id: slot.teamId,
      player_id: playerId,
      overall: slot.overall,
      partner_ids: partners,
      clock: season.clock_deadline ? "running" : season.clock_paused_ms != null ? "paused" : "off",
    };
    seasonUpdate = {
      pending_deal: pending,
      clock_deadline: null,
      clock_paused_ms: pending.clock === "off" ? null : season.pick_seconds * 1000,
    };
  }
  if (!pending) {
    // Then any picks with only one possible outcome (e.g. the last setter for the last spot)
    forced = forcedPicks(data.setup, order, after);
    after = [...after, ...forced];
    // Last pick in: the draft is complete; otherwise the next team gets a fresh clock
    seasonUpdate = !currentSlot(order, after) ? { status: "complete", clock_deadline: null, clock_paused_ms: null } : clockReset(season);
  }

  const row = (p: typeof mainPick, extra: { made_by?: string | null; deal_of?: number }) => ({
    team_id: p.teamId,
    round: p.round,
    overall: p.overall,
    player_id: p.playerId,
    ...extra,
  });
  const rows = [
    row(mainPick, { made_by: viewer.userId }),
    ...placed.map((p) => row(p, { deal_of: slot.overall })),
    ...forced.map((p) => row(p, { deal_of: slot.overall })),
  ];
  const error = await savePicks(ctx, rows, seasonUpdate);
  if (error) {
    // Refused saves leave no other trace on Vercel (Postgres logs "The board changed" for RD409)
    const why = error.code === BOARD_CHANGED ? "board changed" : error.code === "23505" ? "already taken" : `error ${error.code}`;
    console.log(`[pick] refused: ${why} at #${slot.overall} (${Date.now() - t0}ms, load ${tLoaded - t0})`);
    refresh();
    // Someone else changed the board first (a pick, an undo, a reshuffle): this tap was for a board that's gone
    return { error: error.code === "23505" || error.code === BOARD_CHANGED ? STALE_PICK : "Couldn't save the pick." };
  }
  const tSaved = Date.now();
  if (placed.length) runAfter(() => logAutoPicks(data, placed, "package deal"));
  if (forced.length) runAfter(() => logAutoPicks(data, forced, "only valid choice"));
  // No page is built into the answer: the screen already shows the pick as saved and reloads in the background
  // (building the whole board here was most of a pick's wait)
  const tDone = Date.now();
  console.log(`[pick] ${tDone - t0}ms (load ${tLoaded - t0}, save ${tSaved - tLoaded}, after ${tDone - tSaved})`);
  runAfter(() => logBoard(ctx, viewer, "pick", { player: playerName(data, playerId), overall: slot.overall }, slot.teamId));
  return {};
}

/** The timer as it was before a package deal paused the draft, with fresh time for the next pick. */
function clockAfterDeal(season: Season, pending: PendingDeal) {
  if (pending.clock === "running")
    return { clock_deadline: new Date(Date.now() + season.pick_seconds * 1000).toISOString(), clock_paused_ms: null };
  if (pending.clock === "paused") return { clock_deadline: null, clock_paused_ms: season.pick_seconds * 1000 };
  return { clock_deadline: null, clock_paused_ms: null };
}

/**
 * Admins: place a drafted player's package-deal partners on their team, each in one
 * of the team's open rounds. Then the draft carries on.
 */
export async function placeDealPartners(leagueSlug: string, seasonSlug: string, rounds: Record<string, number>): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { league, season, data, picks, order } = ctx;
  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.isAdmin) return { error: "Only league admins can place package deals." };
  const pending = season.pending_deal;
  if (!pending) return { error: "There's no package deal waiting." };

  const open = openRounds(order, picks, pending.team_id);
  const chosen = pending.partner_ids.map((id) => rounds[id]);
  if (chosen.some((r) => !open.includes(r))) return { error: "Pick an open round for each player." };
  if (new Set(chosen).size !== chosen.length) return { error: "Each player needs a different round." };

  const placed = pending.partner_ids.map((id, i) => {
    const slot = order.find((s) => s.teamId === pending.team_id && s.round === chosen[i])!;
    return { overall: slot.overall, round: slot.round, teamId: pending.team_id, playerId: id };
  });
  // Then any picks with only one possible outcome, and the draft carries on: all saved in one step
  const after = [...picks, ...placed];
  const forced = forcedPicks(data.setup, order, after);
  const complete = !currentSlot(order, [...after, ...forced]);
  const row = (p: (typeof placed)[number], madeBy: string | null) => ({
    team_id: p.teamId,
    round: p.round,
    overall: p.overall,
    player_id: p.playerId,
    made_by: madeBy,
    deal_of: pending.overall,
  });
  const error = await savePicks(
    ctx,
    [...placed.map((p) => row(p, viewer.userId)), ...forced.map((p) => row(p, null))],
    complete
      ? { pending_deal: null, status: "complete", clock_deadline: null, clock_paused_ms: null }
      : { pending_deal: null, ...clockAfterDeal(season, pending) },
  );
  refresh();
  if (error) {
    console.log(`[deal] refused: ${error.code === BOARD_CHANGED ? "board changed" : `error ${error.code}`} for #${pending.overall}`);
    return { error: "Couldn't place them. The board has been updated; try again." };
  }
  if (forced.length) runAfter(() => logAutoPicks(data, forced, "only valid choice"));
  return {};
}

/** Admins: take back the most recent pick (never a captain or package-deal spot). */
export async function undoLastPick(leagueSlug: string, seasonSlug: string): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { league, season, data, picks, order } = ctx;
  if (season.status !== "drafting" && season.status !== "complete") return { error: "The draft isn't running." };

  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.isAdmin) return { error: "Only league admins can undo picks." };

  const last = lastUndoablePick(order, picks);
  if (!last) return { error: "There's no pick to undo." };
  const seasonUpdate = season.pending_deal
    ? // Undoing the pick that's waiting on its partners: back to how the timer was
      { pending_deal: null, ...clockAfterDeal(season, season.pending_deal) }
    : season.status === "complete"
      ? // Undoing the final pick: the timer comes back stopped at 0:00 (no glow); the admin can start it again
        { status: "drafting", clock_deadline: null, clock_paused_ms: 0 }
      : clockReset(season);
  // The pick, any partners or forced picks it brought, and the clock, in one step, only if the board is as read
  const { error } = await ctx.db.rpc("undo_pick", {
    p_season: season.id,
    p_overall: last.overall,
    p_season_update: seasonUpdate,
    p_expect: boardRead(ctx),
  });
  if (error) {
    console.log(`[undo] refused: ${error.code === BOARD_CHANGED ? "board changed" : `error ${error.code}`} at #${last.overall}`);
  }
  refresh();
  if (error?.code === BOARD_CHANGED) return { error: "The board just changed. Check it and undo again if you still need to." };
  if (error) return { error: "Couldn't undo the pick." };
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
  // After lock (until archived) captains can still rename their own team; admins use the Captains page
  if (season.status === "locked" && !viewer.captainOf.includes(teamId)) {
    return { error: "The draft is locked. Rename teams on the season's Captains page." };
  }

  const clean = name.trim().slice(0, 40);
  // Names must be clearly different from the other teams' ("Fuzzy Dice" vs "Fuzzzy Die")
  const own = data.teams.find((t) => t.id === teamId)!;
  const ownDefault = defaultTeamNamesById(data.teams, (id) => data.players.get(id)).get(teamId);
  const clash =
    clean &&
    clean !== ownDefault &&
    clean !== own.name &&
    tooSimilarTeamName(
      clean,
      data.teams.filter((t) => t.id !== teamId).map((t) => t.name),
    );
  if (clash) return { error: `"${clean}" is too close to "${clash}". Pick a name that's clearly different.` };
  const { error } = await db
    .from("teams")
    .update({ name: clean || null })
    .eq("id", teamId)
    .eq("season_id", season.id);
  if (error) return { error: "Couldn't rename the team." };
  refresh();
  await logBoard(ctx, viewer, "team_rename", { name: clean || null }, teamId);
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
  await logBoard(ctx, viewer, "queue_update", { count: playerIds.length }, teamId);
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
    .in(
      "player_id",
      ctx.data.teams.map((t) => t.captain_player_id),
    )
    .returns<{ player_id: string; phone: string | null; email: string | null }[]>();
  const by = new Map((contacts ?? []).map((c) => [c.player_id, c]));
  // Links get opened on other phones, so not "localhost" (SITE_URL)
  const origin = await linkOrigin();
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

type LinkResult = { teamId: string; link?: string; error?: string };

/** Every captain's permanent link (/c/<token>), made the first time it's needed. */
async function permanentLinks(r: Extract<Awaited<ReturnType<typeof captainsForLinks>>, { ctx: unknown }>) {
  const tokens = await captainLinkTokens(r.ctx.db, r.ctx.data.teams);
  return new Map([...tokens].map(([teamId, token]) => [teamId, captainLinkUrl(r.origin, token)]));
}

/** Emails every captain their permanent link, from the league ("BVLA via RecDraft"). */
export async function emailCaptainLinks(
  leagueSlug: string,
  seasonSlug: string,
  /** Only these teams' captains (all when left out) */
  teamIds?: string[],
): Promise<{ error?: string; results?: LinkResult[] }> {
  const r = await captainsForLinks(leagueSlug, seasonSlug);
  if ("error" in r) return { error: r.error };
  const links = await permanentLinks(r);
  const minute = Math.floor(Date.now() / 60_000);
  const results: LinkResult[] = [];
  for (const c of r.captains) {
    if (teamIds && !teamIds.includes(c.teamId)) continue;
    const link = links.get(c.teamId);
    if (!c.email || !link) {
      results.push({ teamId: c.teamId, link, error: "No email on file" });
      continue;
    }
    const content = captainLinkEmail({
      firstName: c.firstName,
      league: r.ctx.league.name,
      season: r.ctx.season.name,
      link,
    });
    const { error } = await sendEmail({
      from: leagueSender(r.ctx.league),
      to: c.email,
      ...content,
      // A double click within the same minute doesn't send twice
      idempotencyKey: `captain-link/${c.teamId}/${minute}`,
    });
    results.push({ teamId: c.teamId, link, error });
  }
  return { results };
}

/**
 * Texts each chosen captain their permanent link through Twilio, once the texting
 * campaign is approved (see textingStatus). "BVLA via RecDraft: Hi Jamie, ..."
 */
export async function textCaptainLinks(
  leagueSlug: string,
  seasonSlug: string,
  teamIds: string[],
): Promise<{ error?: string; results?: LinkResult[] }> {
  const status = await textingStatus();
  if (!status.ready) return { error: status.reason };
  const r = await captainsForLinks(leagueSlug, seasonSlug);
  if ("error" in r) return { error: r.error };
  const links = await permanentLinks(r);
  const results: LinkResult[] = [];
  for (const c of r.captains) {
    if (!teamIds.includes(c.teamId)) continue;
    const link = links.get(c.teamId);
    if (!c.phone || !link) {
      results.push({ teamId: c.teamId, link, error: "No phone on file" });
      continue;
    }
    const hi = c.firstName ? `Hi ${c.firstName}, here's` : "Here's";
    const body = `${r.ctx.league.name} via RecDraft: ${hi} your captain link for the ${r.ctx.season.name} draft: ${link} Reply STOP to opt out.`;
    const { error } = await sendText(c.phone, body);
    results.push({ teamId: c.teamId, link, error });
  }
  return { results };
}

/** Every captain's permanent link, to copy or text from the admin's own phone. */
export async function captainTextLinks(
  leagueSlug: string,
  seasonSlug: string,
): Promise<{ error?: string; links?: { teamId: string; link?: string; error?: string }[] }> {
  const r = await captainsForLinks(leagueSlug, seasonSlug);
  if ("error" in r) return { error: r.error };
  const links = await permanentLinks(r);
  return { links: r.captains.map((c) => ({ teamId: c.teamId, link: links.get(c.teamId) })) };
}

// ---------------------------------------------------------------------------
// Trades: captain proposes N-for-N → other captain accepts → league admin approves
// ---------------------------------------------------------------------------

/** Who's on each team right now (picks after trades, incl. captains/package deals). */
function currentRosters(data: Awaited<ReturnType<typeof loadSeasonData>>): Record<string, string[]> {
  const rosters: Record<string, string[]> = Object.fromEntries(data.teams.map((t) => [t.id, []]));
  for (const p of data.picks) rosters[p.current_team_id]?.push(p.player_id);
  return rosters;
}

async function tradeContext(leagueSlug: string, seasonSlug: string) {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." } as const;
  if (ctx.season.status !== "complete" || ctx.season.archived_at) {
    return { error: "Trades can only happen after the draft is done and before it's locked." } as const;
  }
  const viewer = await getViewer(ctx.league.id, ctx.data.teams);
  return { ...ctx, viewer };
}

/** Captain proposes: their players (give) for the other team's players (receive), same number each. */
export async function proposeTrade(
  leagueSlug: string,
  seasonSlug: string,
  fromTeamId: string,
  toTeamId: string,
  give: string[],
  receive: string[],
): Promise<Result> {
  const ctx = await tradeContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { db, season, data, viewer } = ctx;
  if (!viewer.captainOf.includes(fromTeamId)) return { error: "Only this team's captain can propose its trades." };
  if (!data.teams.some((t) => t.id === toTeamId)) return { error: "Team not found." };

  const check = validateTrade(data.setup, currentRosters(data), fromTeamId, toTeamId, give, receive);
  if (!check.ok) return { error: check.error };

  const { data: trade, error } = await db
    .from("trades")
    .insert({ season_id: season.id, from_team_id: fromTeamId, to_team_id: toTeamId, status: "proposed" })
    .select("id")
    .single<{ id: string }>();
  if (error || !trade) return { error: "Couldn't send the trade." };
  const { error: playersError } = await db
    .from("trade_players")
    .insert([
      ...give.map((player_id) => ({ trade_id: trade.id, player_id, from_team_id: fromTeamId })),
      ...receive.map((player_id) => ({ trade_id: trade.id, player_id, from_team_id: toTeamId })),
    ]);
  if (playersError) {
    await db.from("trades").delete().eq("id", trade.id);
    return { error: "Couldn't send the trade." };
  }
  refresh();
  await logBoard(ctx, viewer, "trade_proposed", undefined, fromTeamId);
  return {};
}

async function loadTrade(tradeId: string, seasonId: string) {
  const { data: trade } = await createAdminClient()
    .from("trades")
    .select("id, season_id, from_team_id, to_team_id, status, trade_players(player_id, from_team_id)")
    .eq("id", tradeId)
    .eq("season_id", seasonId)
    .maybeSingle<{
      id: string;
      season_id: string;
      from_team_id: string;
      to_team_id: string;
      status: string;
      trade_players: { player_id: string; from_team_id: string }[];
    }>();
  return trade;
}

/** The other captain accepts or declines. Accepted trades go through right away when the season needs only the captain to OK them; otherwise a league admin approves them next. */
export async function respondToTrade(leagueSlug: string, seasonSlug: string, tradeId: string, accept: boolean): Promise<Result> {
  const ctx = await tradeContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const trade = await loadTrade(tradeId, ctx.season.id);
  if (!trade || trade.status !== "proposed") return { error: "That trade isn't waiting for an answer anymore." };
  if (!ctx.viewer.captainOf.includes(trade.to_team_id)) return { error: "Only the other team's captain can answer this trade." };
  if (accept) {
    const give = trade.trade_players.filter((p) => p.from_team_id === trade.from_team_id).map((p) => p.player_id);
    const receive = trade.trade_players.filter((p) => p.from_team_id === trade.to_team_id).map((p) => p.player_id);
    const check = validateTrade(ctx.data.setup, currentRosters(ctx.data), trade.from_team_id, trade.to_team_id, give, receive);
    if (!check.ok) return { error: check.error };
  }
  await ctx.db
    .from("trades")
    .update({ status: accept ? "accepted" : "rejected" })
    .eq("id", trade.id);
  // Captain-only approval: the players move now (if this fails, it waits for an admin)
  let approveError: string | undefined;
  if (accept && tradeApprovalOf(ctx.season) === "captain") {
    const { error } = await ctx.db.rpc("approve_trade", { p_trade: trade.id });
    if (error)
      approveError = error.code === "P0001" ? error.message : "Accepted, but the trade didn't go through. A league admin can approve it.";
  }
  refresh();
  await logBoard(ctx, ctx.viewer, "trade_answered", { accepted: accept }, trade.to_team_id);
  return approveError ? { error: approveError } : {};
}

/** The proposing captain takes it back (before an admin approves). */
export async function cancelTrade(leagueSlug: string, seasonSlug: string, tradeId: string): Promise<Result> {
  const ctx = await tradeContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const trade = await loadTrade(tradeId, ctx.season.id);
  if (!trade || (trade.status !== "proposed" && trade.status !== "accepted")) return { error: "That trade is already closed." };
  if (!ctx.viewer.captainOf.includes(trade.from_team_id) && !ctx.viewer.isAdmin)
    return { error: "Only the captain who proposed it can cancel it." };
  await ctx.db.from("trades").update({ status: "cancelled" }).eq("id", trade.id);
  refresh();
  return {};
}

/** League admin approves (players move) or rejects an accepted trade. */
export async function reviewTrade(leagueSlug: string, seasonSlug: string, tradeId: string, approve: boolean): Promise<Result> {
  const ctx = await tradeContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  if (!ctx.viewer.isAdmin) return { error: "Only league admins can approve trades." };
  const trade = await loadTrade(tradeId, ctx.season.id);
  // Admins can decide even before the other captain answers (e.g. they agreed in person)
  if (!trade || (trade.status !== "accepted" && trade.status !== "proposed")) return { error: "That trade is already decided." };
  if (!approve) {
    await ctx.db.from("trades").update({ status: "rejected" }).eq("id", trade.id);
    refresh();
    return {};
  }
  const give = trade.trade_players.filter((p) => p.from_team_id === trade.from_team_id).map((p) => p.player_id);
  const receive = trade.trade_players.filter((p) => p.from_team_id === trade.to_team_id).map((p) => p.player_id);
  const check = validateTrade(ctx.data.setup, currentRosters(ctx.data), trade.from_team_id, trade.to_team_id, give, receive);
  if (!check.ok) return { error: check.error };
  if (trade.status === "proposed") await ctx.db.from("trades").update({ status: "accepted" }).eq("id", trade.id);
  const { error } = await ctx.db.rpc("approve_trade", { p_trade: trade.id });
  if (error) return { error: error.code === "P0001" ? error.message : "Couldn't approve the trade." };
  refresh();
  await logBoard(ctx, ctx.viewer, "trade_reviewed", { approved: approve });
  return {};
}

// ---- Pick timer (admins run it from the board) ----

/** After a pick or an undo: the team now on the clock gets the full time, if the timer is on (null when it's off) */
function clockReset(season: Season): Record<string, unknown> | null {
  const fresh = () => new Date(Date.now() + season.pick_seconds * 1000).toISOString();
  if (season.clock_deadline) return { clock_deadline: fresh() };
  if (season.clock_paused_ms) return { clock_paused_ms: season.pick_seconds * 1000 };
  // Stopped at 0:00: the next team gets a running clock
  if (season.clock_paused_ms === 0) return { clock_deadline: fresh(), clock_paused_ms: null };
  return null;
}

async function clockContext(leagueSlug: string, seasonSlug: string) {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." } as const;
  if (ctx.season.status !== "drafting") return { error: "The draft isn't running." } as const;
  if (ctx.season.pending_deal) return { error: "Place the package deal first." } as const;
  if (ctx.season.pick_seconds === TIMER_OFF) return { error: "The pick timer is off in this season's settings." } as const;
  const viewer = await getViewer(ctx.league.id, ctx.data.teams);
  if (!viewer.isAdmin) return { error: "Only league admins can run the timer." } as const;
  return ctx;
}

/** Time left right now (running or paused). */
function remainingMs(season: Season): number {
  if (season.clock_paused_ms != null) return season.clock_paused_ms;
  if (season.clock_deadline) return Math.max(0, Date.parse(season.clock_deadline) - Date.now());
  return season.pick_seconds * 1000;
}

/** Starts the timer for the team on the clock. */
export async function startClock(leagueSlug: string, seasonSlug: string): Promise<Result> {
  const ctx = await clockContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { db, season } = ctx;
  await db
    .from("seasons")
    .update({ clock_deadline: new Date(Date.now() + season.pick_seconds * 1000).toISOString(), clock_paused_ms: null })
    .eq("id", season.id);
  // No page built into the answer (slow when the database is): the admin's screen reloads itself, everyone
  // else hears about the change from the board_changed trigger
  return {};
}

/** Pause or resume picks when there's no pick timer: captains can't pick while paused (admins still can). */
export async function pausePicks(leagueSlug: string, seasonSlug: string, pause: boolean): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug, { viewer: true });
  if (!ctx) return { error: "Season not found." };
  const { db, season, viewer } = ctx;
  if (season.status !== "drafting") return { error: "The draft isn't running." };
  if (!viewer!.isAdmin) return { error: "Only league admins can pause the draft." };
  const { error } = await db.from("seasons").update({ picks_paused: pause }).eq("id", season.id);
  if (error) return { error: error.code === "PGRST204" ? "Almost ready: try again in a minute." : "Couldn't change it." };
  // No page built into the answer (slow when the database is): the admin's screen reloads itself, everyone
  // else hears about the change from the board_changed trigger
  return {};
}

/** Pause (keeps the time left) or resume. */
export async function pauseClock(leagueSlug: string, seasonSlug: string, pause: boolean): Promise<Result> {
  const ctx = await clockContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { db, season } = ctx;
  const left = remainingMs(season);
  await db
    .from("seasons")
    .update(
      pause
        ? { clock_deadline: null, clock_paused_ms: Math.round(left) }
        : { clock_deadline: new Date(Date.now() + left).toISOString(), clock_paused_ms: null },
    )
    .eq("id", season.id);
  // No page built into the answer (slow when the database is): the admin's screen reloads itself, everyone
  // else hears about the change from the board_changed trigger
  return {};
}

/** Changes the timer for this and every later pick (see adjustedRemaining for the current one). */
export async function setPickSeconds(leagueSlug: string, seasonSlug: string, seconds: number): Promise<Result> {
  if (!PICK_SECONDS.includes(seconds as (typeof PICK_SECONDS)[number])) return { error: "Pick a timer from the list." };
  const ctx = await clockContext(leagueSlug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { db, season } = ctx;
  const update: Partial<Season> = { pick_seconds: seconds };
  const left = adjustedRemaining(remainingMs(season), season.pick_seconds, seconds);
  if (season.clock_deadline) update.clock_deadline = new Date(Date.now() + left).toISOString();
  else if (season.clock_paused_ms != null) update.clock_paused_ms = Math.round(left);
  await db.from("seasons").update(update).eq("id", season.id);
  // No page built into the answer (slow when the database is): the admin's screen reloads itself, everyone
  // else hears about the change from the board_changed trigger
  return {};
}

// ---- Captains' own mock drafts (before the draft, private to the captain) ----

export async function saveCaptainMock(
  leagueSlug: string,
  seasonSlug: string,
  teamId: string,
  order: string[],
  picks: MockPick[],
): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { db, league, season, data } = ctx;
  if (season.status !== "setup") return { error: "Mock drafts close when the real draft starts." };
  const viewer = await getViewer(league.id, data.teams);
  if (!viewer.captainOf.includes(teamId)) return { error: "Only this team's captain can save its mock draft." };
  const teamIds = data.teams.map((t) => t.id);
  if (order.length !== teamIds.length || new Set(order).size !== order.length || !order.every((id) => teamIds.includes(id))) {
    return { error: "The order must include every team exactly once." };
  }
  const fitted = fitMock(data.setup, { order, picks });
  const row = {
    season_id: season.id,
    team_id: teamId,
    team_order: fitted.order,
    picks: fitted.picks,
    updated_at: new Date().toISOString(),
    updated_by: viewer.userId,
  };
  const { data: existing } = await db
    .from("mock_drafts")
    .select("id")
    .eq("season_id", season.id)
    .eq("team_id", teamId)
    .maybeSingle<{ id: string }>();
  const { error } = existing ? await db.from("mock_drafts").update(row).eq("id", existing.id) : await db.from("mock_drafts").insert(row);
  if (error) return { error: "Couldn't save your mock draft." };
  await logBoard(ctx, viewer, "captain_mock_saved", undefined, teamId);
  return {};
}

export async function deleteCaptainMock(leagueSlug: string, seasonSlug: string, teamId: string): Promise<Result> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const viewer = await getViewer(ctx.league.id, ctx.data.teams);
  if (!viewer.captainOf.includes(teamId)) return { error: "Only this team's captain can delete its mock draft." };
  const { error } = await ctx.db.from("mock_drafts").delete().eq("season_id", ctx.season.id).eq("team_id", teamId);
  if (error) return { error: "Couldn't delete it." };
  refresh();
  return {};
}

/** The board's mock draft tabs: who looked at the official mock or their own (once per half hour). */
export async function logMockView(leagueSlug: string, seasonSlug: string, which: "league" | "own"): Promise<void> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return;
  const viewer = await getViewer(ctx.league.id, ctx.data.teams);
  if (which === "own" && (viewer.isAdmin || !viewer.captainOf.length)) return;
  const captain = !viewer.isAdmin && viewer.captainOf.length > 0;
  if (which === "own" || captain || viewer.isAdmin) {
    await logBoard(ctx, viewer, which === "own" ? "captain_mock_viewed" : "league_mock_viewed");
    return;
  }
  // Public
  await logActivity({
    leagueId: ctx.league.id,
    seasonId: ctx.season.id,
    kind: "league_mock_viewed",
    actorType: "public",
    dedupeMinutes: 30,
  });
}

/** A captain's read-only link to their own mock draft (/v/<token>, never editable) */
export async function shareCaptainMock(leagueSlug: string, seasonSlug: string, teamId: string): Promise<{ link?: string; error?: string }> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const viewer = await getViewer(ctx.league.id, ctx.data.teams);
  if (!viewer.captainOf.includes(teamId)) return { error: "Only this team's captain can share its mock draft." };
  const { data: row } = await ctx.db
    .from("mock_drafts")
    .select("id, view_token")
    .eq("season_id", ctx.season.id)
    .eq("team_id", teamId)
    .maybeSingle<{ id: string; view_token: string | null }>();
  if (!row) return { error: "Make a few picks first." };
  let view = row.view_token;
  if (!view) {
    view = newToken();
    const { error } = await ctx.db.from("mock_drafts").update({ view_token: view }).eq("id", row.id);
    if (error) return { error: "Couldn't make a link." };
  }
  return { link: `${await linkOrigin()}/v/${view}` };
}

/**
 * A guest starts their own mock draft from the public board: their email (a player on file is
 * recognised, so no name), or email and name. Nothing opens until they confirm the email: we send a
 * confirmation link, and the waiting page moves on once they've used it (guestMockStatus).
 */
export async function startGuestMock(
  leagueSlug: string,
  seasonSlug: string,
  rawEmail: string,
  rawName?: string,
): Promise<{ waitKey?: string; needName?: boolean; error?: string }> {
  const ctx = await loadForPick(leagueSlug, seasonSlug);
  if (!ctx) return { error: "Season not found." };
  const { db, league, season, data } = ctx;
  if (league.is_private || season.is_private) return { error: "This season is private." };
  if (season.status !== "setup" || season.archived_at) return { error: "Mock drafts are closed for this season." };
  if (!data.teams.length) return { error: "The captains aren't set yet." };
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email." };

  // A player in this league with that email: that's who they are
  const { data: matches } = await db
    .from("player_contacts")
    .select("player_id, players!inner(first_name, last_name, league_id)")
    .ilike("email", email)
    .eq("players.league_id", league.id)
    .limit(1)
    .returns<{ player_id: string; players: { first_name: string; last_name: string } }[]>();
  const player = matches?.[0];
  let name = player
    ? `${player.players.first_name} ${player.players.last_name}`.trim()
    : (rawName ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!player && name.length < 2) return { needName: true };

  // Their mock from before (same email), or a new one
  const { data: existing } = await db
    .from("personal_mocks")
    .select("id, verify_sent_at")
    .eq("season_id", season.id)
    .eq("kind", "guest")
    .ilike("email", email)
    .limit(1)
    .maybeSingle<{ id: string; verify_sent_at: string | null }>();
  if (existing?.verify_sent_at && Date.now() - new Date(existing.verify_sent_at).getTime() < 60_000) {
    return { error: "We just sent you an email. Check your inbox (and spam), or try again in a minute." };
  }
  const { count } = await db
    .from("personal_mocks")
    .select("id", { count: "exact", head: true })
    .eq("season_id", season.id)
    .is("verified_at", null)
    .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  if (!existing && (count ?? 0) >= 30) return { error: "Lots of people are starting mock drafts right now. Try again in a few minutes." };

  const code = newToken();
  const waitKey = newToken();
  const fields = {
    verify_code: code,
    wait_key: waitKey,
    verify_sent_at: new Date().toISOString(),
    ...(player ? { player_id: player.player_id, name } : {}),
  };
  if (existing) {
    const { error } = await db.from("personal_mocks").update(fields).eq("id", existing.id);
    if (error) return { error: "Couldn't start your mock draft." };
  } else {
    if (!name) name = email;
    const { error } = await db
      .from("personal_mocks")
      .insert({ season_id: season.id, token: newToken(), kind: "guest", name, email, verified_at: null, ...fields });
    if (error) return { error: "Couldn't start your mock draft." };
  }
  const link = `${await linkOrigin()}/verify-mock/${code}`;
  const first = name.split(" ")[0] || "there";
  const sent = await sendEmail({
    from: leagueSender(league),
    to: email,
    subject: `Confirm your email: ${league.name} mock draft`,
    text: `Hi ${first}!\n\nConfirm your email to start your mock draft for the ${league.name} ${season.name} draft:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717"><p style="font-size:22px;font-weight:800;margin:0 0 24px">${esc(league.name)}</p><h1 style="font-size:20px;margin:0 0 12px">Hi ${esc(first)}! Confirm your email</h1><p style="font-size:15px;line-height:1.5;margin:0 0 24px">Then you can start your mock draft for the ${esc(season.name)} draft.</p><p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Confirm my email</a></p><p style="font-size:13px;line-height:1.5;color:#737373;margin:0">If you didn't ask for this, you can ignore this email.</p></div>`,
  });
  if (sent.error) return { error: "We couldn't send the email. Check the address and try again." };
  return { waitKey };
}

/** The waiting page: has this guest confirmed their email yet? Then their mock's link. */
export async function guestMockStatus(waitKey: string): Promise<{ token?: string }> {
  if (!/^[A-Za-z0-9]{16,64}$/.test(waitKey)) return {};
  const { data } = await createAdminClient()
    .from("personal_mocks")
    .select("token, verified_at")
    .eq("wait_key", waitKey)
    .maybeSingle<{ token: string; verified_at: string | null }>();
  return data?.verified_at ? { token: data.token } : {};
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Is a guest's remembered mock (this browser) still there? Deleted ones are forgotten on the board. */
export async function guestMockExists(token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return false;
  const { data } = await createAdminClient().from("personal_mocks").select("id").eq("token", token).maybeSingle<{ id: string }>();
  return !!data;
}
