import "server-only";
import { allRows } from "./all-rows";
import { contactRules, missingContact, needsText, type ContactRules } from "./contact-rules";
import { notFound } from "next/navigation";
import { defaultTeamNames, validateSeasonSetup, type SeasonSetup } from "./draft";
import type { requireLeagueAdmin } from "./auth";
import type { PackageDealRow, PickRow, Player, Position, Season, SeasonPlayerRow, Team } from "./types";

type Db = Awaited<ReturnType<typeof requireLeagueAdmin>>["supabase"];

/** "2026-09-01" → "Sep 2026" */
export function monthLabel(date: string | null): string {
  if (!date) return "";
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** "Sep 2026 – Nov 2026", "Sep 2026", or "" */
export function seasonDates(s: Pick<Season, "starts_on" | "ends_on">): string {
  const start = monthLabel(s.starts_on);
  const end = monthLabel(s.ends_on);
  return start && end && start !== end ? `${start} – ${end}` : start || end;
}

/** Seasons sort by start month (undated last), then name. */
export function compareSeasons(a: Season, b: Season): number {
  if (a.starts_on !== b.starts_on) {
    if (!a.starts_on) return 1;
    if (!b.starts_on) return -1;
    return a.starts_on < b.starts_on ? -1 : 1;
  }
  return a.name.localeCompare(b.name);
}

export async function loadSeason(supabase: Db, leagueId: string, slug: string): Promise<Season> {
  const { data } = await supabase.from("seasons").select("*").eq("league_id", leagueId).eq("slug", slug).maybeSingle<Season>();
  if (!data) notFound();
  return data;
}

export interface SeasonData {
  season: Season;
  teams: Team[];
  deals: PackageDealRow[];
  /** Package deals between regular players, both directions */
  links: { player_id: string; partner_id: string }[];
  roster: SeasonPlayerRow[];
  limits: Record<string, number>;
  positions: Position[];
  players: Map<string, Player>;
  picks: PickRow[];
  setup: SeasonSetup;
}

/** A copy of the row without an embedded extra */
const without = <T extends object>(row: T, key: string): T => {
  const copy = { ...row } as Record<string, unknown>;
  delete copy[key];
  return copy as T;
};

type TeamRow = Omit<Team, "name" | "custom_name"> & { name: string | null };

/** Teams with their captain's player record: what loadSeasonData's pick-path mode reads in place of the whole players table */
export type TeamsWithCaptain = PromiseLike<{ data: (TeamRow & { captain: Player | null })[] | null }>;

/** The pick path's teams query. Start it first, so the viewer lookup can share it (loadSeasonData's `teams` option). */
export function teamsWithCaptain(supabase: Db, seasonId: string): TeamsWithCaptain {
  // Promise.resolve: one request however many places wait on it
  return Promise.resolve(
    supabase
      .from("teams")
      .select("*, captain:players!teams_captain_player_id_fkey(*)")
      .eq("season_id", seasonId)
      .returns<(TeamRow & { captain: Player | null })[]>(),
  );
}

/**
 * Everything about a season, plus the draft engine's view of it.
 * `pick: { teams }` is the lighter read for the pick path: the same result, except `players` holds only the
 * roster and the team captains (not the whole league), and package deals come in the same trip as the rest.
 */
export async function loadSeasonData(supabase: Db, season: Season, pick?: { teams: TeamsWithCaptain }): Promise<SeasonData> {
  const [teamsRes, rosterRes, limitsRes, positionsRes, playersRes, picksRes, linksRes, dealsRes] = await Promise.all([
    pick ? pick.teams : supabase.from("teams").select("*").eq("season_id", season.id).returns<TeamRow[]>(),
    pick
      ? supabase
          .from("season_players")
          .select("*, players(*)")
          .eq("season_id", season.id)
          .returns<(SeasonPlayerRow & { players: Player | null })[]>()
      : supabase.from("season_players").select("*").eq("season_id", season.id).returns<SeasonPlayerRow[]>(),
    supabase
      .from("season_position_limits")
      .select("position_id, roster_count")
      .eq("season_id", season.id)
      .returns<{ position_id: string; roster_count: number }[]>(),
    supabase.from("positions").select("*").eq("league_id", season.league_id).order("sort_order").returns<Position[]>(),
    pick
      ? Promise.resolve({ data: [] as Player[] })
      : allRows((from, to) =>
          supabase.from("players").select("*").eq("league_id", season.league_id).order("id").range(from, to).returns<Player[]>(),
        ),
    supabase.from("picks").select("*").eq("season_id", season.id).order("overall").returns<PickRow[]>(),
    supabase
      .from("season_links")
      .select("player_id, partner_id")
      .eq("season_id", season.id)
      .returns<{ player_id: string; partner_id: string }[]>(),
    pick
      ? supabase
          .from("package_deals")
          .select("*, teams!inner(season_id)")
          .eq("teams.season_id", season.id)
          .returns<(PackageDealRow & { teams: unknown })[]>()
      : Promise.resolve(null),
  ]);
  const playersById = new Map((playersRes.data ?? []).map((p) => [p.id, p]));
  for (const t of (teamsRes.data ?? []) as { captain?: Player | null }[]) if (t.captain) playersById.set(t.captain.id, t.captain);
  for (const r of (rosterRes.data ?? []) as { players?: Player | null }[]) if (r.players) playersById.set(r.players.id, r.players);
  const teamRows = (teamsRes.data ?? []).map((t) => without(t, "captain") as TeamRow);
  const defaults = defaultTeamNamesById(teamRows, (id) => playersById.get(id));
  const teams: Team[] = teamRows
    .map((t) => ({
      ...t,
      name: t.name || defaults.get(t.id)!,
      custom_name: !!t.name,
    }))
    .sort((a, b) => (a.draft_slot ?? 99) - (b.draft_slot ?? 99) || a.name.localeCompare(b.name));
  // The pick path already read them (above); otherwise a second trip, once the teams are known
  const { data: dealsData } = dealsRes
    ? { data: (dealsRes.data ?? []).map((d) => without(d, "teams") as PackageDealRow) }
    : teams.length
      ? await supabase
          .from("package_deals")
          .select("*")
          .in(
            "team_id",
            teams.map((t) => t.id),
          )
          .returns<PackageDealRow[]>()
      : { data: [] as PackageDealRow[] };
  const deals = dealsData ?? [];
  const roster = (rosterRes.data ?? []).map((r) => without(r, "players") as SeasonPlayerRow);
  const positions = positionsRes.data ?? [];
  const positionIds = new Set(positions.map((p) => p.id));
  // Only positions that still exist count toward the limits
  const limits = Object.fromEntries(
    (limitsRes.data ?? []).filter((l) => positionIds.has(l.position_id)).map((l) => [l.position_id, l.roster_count]),
  );

  const setup: SeasonSetup = {
    settings: {
      teamCount: season.team_count,
      rounds: season.rounds,
      format: season.format,
      reverseFinalRound: season.reverse_final_round,
      captainOnTeam: season.captain_on_team,
      countMode: season.count_mode,
      positionsEnabled: season.positions_enabled,
    },
    teams: teams.map((t) => ({
      id: t.id,
      captainPlayerId: t.captain_player_id,
      captainRound: t.captain_round,
      draftSlot: t.draft_slot,
      packageDeals: deals.filter((d) => d.team_id === t.id).map((d) => ({ playerId: d.player_id, round: d.round })),
    })),
    playerIds: roster.map((r) => r.player_id),
    playerPositions: Object.fromEntries(roster.map((r) => [r.player_id, r.position_id])),
    positionLimits: season.positions_enabled ? limits : {},
    links: (linksRes.data ?? []).map((l) => [l.player_id, l.partner_id]),
  };

  return {
    season,
    teams,
    deals,
    links: linksRes.data ?? [],
    roster,
    limits,
    positions,
    players: playersById,
    picks: picksRes.data ?? [],
    setup,
  };
}

/**
 * "Team Nate" for each team without a name of its own, keyed by team id. Captains who
 * share a first name get their last initial ("Team NateM"); see defaultTeamNames.
 */
export function defaultTeamNamesById(
  teams: { id: string; captain_player_id: string }[],
  playerOf: (id: string) => Pick<Player, "first_name" | "last_name"> | undefined,
): Map<string, string> {
  const captains = teams.map((t) => playerOf(t.captain_player_id));
  const names = defaultTeamNames(captains.map((c) => ({ first: c?.first_name ?? "", last: c?.last_name ?? "" })));
  return new Map(teams.map((t, i) => [t.id, captains[i] ? names[i] : "Team"]));
}

/** "Rivera" → "R." (for leagues that hide last names publicly) */
export function lastInitial(last: string): string {
  const t = last.trim();
  return t ? `${t[0].toUpperCase()}.` : "";
}

/** "Bob Rivera" → "Bob R."; a one-word name stays as it is */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  return parts.length < 2 ? full.trim() : `${parts.slice(0, -1).join(" ")} ${lastInitial(parts[parts.length - 1])}`;
}

export function playerName(p: Pick<Player, "first_name" | "last_name"> | undefined): string {
  return p ? `${p.first_name} ${p.last_name}`.trim() : "Unknown player";
}

/** What still blocks this season's draft (empty = ready), in readable words. */
export function seasonProblems(data: SeasonData): string[] {
  const names = {
    ...Object.fromEntries([...data.players.values()].map((p) => [p.id, playerName(p)])),
    ...Object.fromEntries(data.positions.map((p) => [p.id, p.name])),
  };
  return validateSeasonSetup(data.setup, { names });
}

/**
 * Captain of each team in the given seasons, and whether it won the season, keyed by
 * `${seasonId}:${team name}` (draft history stores the team's name, so this is how a
 * history row finds its captain and its crown).
 */
export async function historyTeams(supabase: Db, seasonIds: string[]): Promise<Map<string, { captain: string; champion: boolean }>> {
  if (!seasonIds.length) return new Map();
  const [{ data }, { data: champs }] = await Promise.all([
    supabase
      .from("teams")
      .select("id, season_id, name, captain_player_id, captain:players!teams_captain_player_id_fkey(first_name, last_name)")
      .in("season_id", seasonIds)
      .returns<
        {
          id: string;
          season_id: string;
          name: string | null;
          captain_player_id: string;
          captain: Pick<Player, "first_name" | "last_name"> | null;
        }[]
      >(),
    // Errors (no champion column yet) just mean no crowns
    supabase.from("seasons").select("champion_team_id").in("id", seasonIds).returns<{ champion_team_id: string | null }[]>(),
  ]);
  const champions = new Set((champs ?? []).map((c) => c.champion_team_id).filter(Boolean));
  const rows = data ?? [];
  const captainOf = new Map(rows.map((t) => [t.captain_player_id, t.captain ?? undefined]));
  const defaults = new Map<string, string>();
  for (const seasonId of new Set(rows.map((t) => t.season_id))) {
    const names = defaultTeamNamesById(
      rows.filter((t) => t.season_id === seasonId),
      (id) => captainOf.get(id),
    );
    names.forEach((v, k) => defaults.set(k, v));
  }
  return new Map(
    rows.map((t) => [
      `${t.season_id}:${t.name || defaults.get(t.id)}`,
      { captain: playerName(t.captain ?? undefined), champion: champions.has(t.id) },
    ]),
  );
}

/**
 * Captains need a phone number: their login link goes out by text (or email, if they have one).
 * Returns a message per captain who's missing one (pass the captains' player ids).
 */
export async function captainContactProblems(
  supabase: Db,
  captainIds: string[],
  players: Map<string, Player>,
  rules: ContactRules = contactRules({}),
): Promise<string[]> {
  if (!captainIds.length) return [];
  const { data } = await supabase
    .from("player_contacts")
    .select("player_id, phone, email")
    .in("player_id", captainIds)
    .returns<{ player_id: string; phone: string | null; email: string | null }[]>();
  const byId = new Map((data ?? []).map((c) => [c.player_id, c]));
  return captainIds.flatMap((id) => {
    const missing = missingContact(rules, "captain", byId.get(id));
    return missing.length ? [`Captain ${playerName(players.get(id))} needs ${needsText(missing)} (Players page).`] : [];
  });
}
