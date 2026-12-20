"use server";

import { roundLabel, roundOk } from "./season-logic";
import { missingContact, needsText } from "@/lib/contact-rules";
import { TEAM_COLORS } from "@/lib/roster-sheet";
import { logAdminAction } from "@/lib/activity";
import { diffSettings, type Change } from "@/lib/setting-changes";
import { tooSimilarTeamName } from "@/lib/team-names";
import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth";
import { dealGroup, dealGroupProblem, shuffleDraftSlotsWithin } from "@/lib/draft";
import { defaultTeamNamesById } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import { seasonCtx, seasonData, namesOf } from "./season-shared";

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

/** Adds a captain (new team) or changes a team's captain, locked round or name. */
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
