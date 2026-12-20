"use server";

import { contactRules, missingContact, needsText } from "@/lib/contact-rules";
import { logAdminAction } from "@/lib/activity";
import { diffSettings } from "@/lib/setting-changes";
import { refresh } from "next/cache";
import { requireLeagueAdmin } from "@/lib/auth";
import { dealGroup, dealGroupProblem } from "@/lib/draft";
import { loadSeason, loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import { namesOf } from "./season-shared";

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

/** Players that stay checked in: package-deal players, linked partners, and captains when they play on their team. */
function rosterKeepSet(season: Awaited<ReturnType<typeof loadSeason>>, data: Awaited<ReturnType<typeof loadSeasonData>>) {
  return new Set([
    ...data.deals.map((d) => d.player_id),
    ...data.links.map((l) => l.player_id),
    ...(season.captain_on_team ? data.teams.map((t) => t.captain_player_id) : []),
  ]);
}

/** Unchecks everyone on the roster except captains who play and package-deal partners. */
export async function clearRoster(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  if (season.status !== "setup") return { error: "The draft has started. Reset it to change the roster." };
  const data = await loadSeasonData(supabase, season);
  const keep = rosterKeepSet(season, data);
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

/**
 * Replaces this season's roster with another season's players (at the
 * positions they had then). Captains on their own team and package-deal
 * partners stay checked in.
 */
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
  const keep = rosterKeepSet(season, data);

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
