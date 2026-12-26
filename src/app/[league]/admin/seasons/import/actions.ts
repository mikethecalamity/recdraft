"use server";

import { redirect } from "next/navigation";
import { allRows } from "@/lib/all-rows";
import { requireLeagueAdmin } from "@/lib/auth";
import { slugify, uniqueSlug } from "@/lib/draft/util";
import type { NameMatch, NamedPlayer } from "@/lib/name-match";
import { nameKey, readSeasonCsv, resolveNames, splitName } from "@/lib/season-import";
import { RESERVED_SEASON_SLUGS } from "@/lib/reserved";
import { overallPick, spotKey, type Placement, type Spot } from "@/lib/board-edit";
import { createAdminClient } from "@/lib/supabase/server";
import type { Position } from "@/lib/types";
import { cleanUrl } from "@/lib/url";

export type SeasonImportPreview = {
  errors: string[];
  warnings: string[];
  settings: {
    teamCount: number;
    rounds: number;
    format: "snake" | "linear";
    reverseFinalRound: boolean;
    captainOnTeam: boolean;
    positionsEnabled: boolean;
    positionCounts: Record<string, number>;
  } | null;
  /** Teams in draft order with their captain */
  teams: { name: string; captain: string; captainRound: number }[];
  picks: number;
  /** Names linked to existing players automatically (identical names) */
  linked: number;
  /** Names that will be new placeholder players */
  added: string[];
  /** Nicknames/typos to confirm: same person or new? */
  questions: { name: string; matches: NameMatch[] }[];
  packageDeals: [string, string][];
  /** Every pick, for the board review: team column (draft order) and round */
  rows: { player: string; team: number; round: number; position: string; captain: boolean }[];
  /** Position name → color */
  positionColors: Record<string, string>;
};

const NO_PLAYERS = "Couldn't read the league's players, so nothing was imported. Try again.";

/** `players` is null when they couldn't all be read: importing then would add people the league already has. */
async function context(leagueSlug: string) {
  const admin = await requireLeagueAdmin(leagueSlug);
  const [{ data: positions }, { data: players }] = await Promise.all([
    admin.supabase.from("positions").select("*").eq("league_id", admin.league.id).returns<Position[]>(),
    allRows((from, to) =>
      admin.supabase
        .from("players")
        .select("slug, first_name, last_name")
        .eq("league_id", admin.league.id)
        .order("id")
        .range(from, to)
        .returns<NamedPlayer[]>(),
    ),
  ]);
  return { ...admin, positions: positions ?? [], players };
}

/** Reads the file and shows what the import would create, without saving anything. */
export async function previewSeasonImport(leagueSlug: string, csv: string): Promise<SeasonImportPreview> {
  const { positions, players } = await context(leagueSlug);
  const result = readSeasonCsv(
    csv,
    positions.map((p) => p.name),
  );
  if (!players) result.errors = [NO_PLAYERS];
  const names = result.errors.length || !players ? [] : resolveNames(result.rows, players);
  return {
    errors: result.errors,
    warnings: result.warnings,
    settings: result.settings,
    teams: result.teams.map((t) => {
      const c = result.rows.find((r) => r.team === t && r.captain);
      return { name: t, captain: c?.player ?? "", captainRound: c?.round ?? 0 };
    }),
    picks: result.rows.length,
    linked: names.filter((n) => n.exact).length,
    added: names.filter((n) => !n.exact && !n.matches.length).map((n) => n.name),
    questions: names.filter((n) => !n.exact && n.matches.length).map((n) => ({ name: n.name, matches: n.matches })),
    packageDeals: result.links,
    rows: result.rows.map((r) => ({
      player: r.player,
      team: result.teams.indexOf(r.team),
      round: r.round,
      position: r.position,
      captain: r.captain,
    })),
    positionColors: Object.fromEntries(positions.map((p) => [p.name, p.color])),
  };
}

/** Month/year selects → "2026-09-01" (both required here). */
function month(formData: FormData, name: string): string | null {
  const m = Number(formData.get(`${name}_month`));
  const y = Number(formData.get(`${name}_year`));
  return m && y ? `${y}-${String(m).padStart(2, "0")}-01` : null;
}

/**
 * Creates the past season. Re-reads the file on the server; `sameAs` holds the
 * answers to "same person?" (name in file → existing slug, or "" for new).
 */
export async function importSeason(
  leagueSlug: string,
  csv: string,
  sameAs: Record<string, string>,
  formData: FormData,
  /** From the board review: player name → spot, or null for undrafted */
  placement?: Placement,
): Promise<{ error?: string }> {
  const { league, positions, players } = await context(leagueSlug);
  if (!players) return { error: NO_PLAYERS };
  const result = readSeasonCsv(
    csv,
    positions.map((p) => p.name),
  );
  if (result.errors.length || !result.settings) return { error: result.errors[0] ?? "The file has problems." };

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Give the season a name." };
  const slug = slugify(String(formData.get("slug") || name));
  if (!slug) return { error: "The URL can only use letters, numbers and dashes." };
  if (RESERVED_SEASON_SLUGS.has(slug)) return { error: `"${slug}" is reserved. Try another URL.` };
  const starts = month(formData, "starts");
  const ends = month(formData, "ends");
  if (!starts || !ends) return { error: "Pick the month and year the season started and ended." };
  if (ends < starts) return { error: "The season can't end before it starts." };
  const link = cleanUrl(formData.get("link_url"));
  if ("error" in link) return { error: link.error };

  // Who's who: identical names link automatically, answered questions follow the
  // answer, everyone else becomes a new placeholder player (name only)
  const resolved = resolveNames(result.rows, players);
  const unanswered = resolved.filter((r) => !r.exact && r.matches.length && !(r.name in sameAs));
  if (unanswered.length) return { error: `Answer "same person?" for ${unanswered[0].name} first.` };

  const taken = new Set(players.map((p) => p.slug));
  const newPlayers: { key: string; first_name: string; last_name: string; slug: string }[] = [];
  const refFor = new Map<string, { slug: string } | { new_key: string }>();
  for (const r of resolved) {
    const answer = sameAs[r.name];
    const existing = r.exact ?? (answer && players.some((p) => p.slug === answer) ? answer : undefined);
    if (existing) {
      refFor.set(nameKey(r.name), { slug: existing });
    } else {
      const { first, last } = splitName(r.name);
      const s = uniqueSlug(slugify(first, last), taken);
      taken.add(s);
      const key = String(newPlayers.length);
      newPlayers.push({ key, first_name: first, last_name: last, slug: s });
      refFor.set(nameKey(r.name), { new_key: key });
    }
  }
  const usedExisting = [...refFor.values()].filter((r) => "slug" in r).map((r) => (r as { slug: string }).slug);
  if (new Set(usedExisting).size !== usedExisting.length) {
    return { error: "Two names in the file are set as the same existing player. Make one of them a new player." };
  }

  const s = result.settings;
  // Board review moves: check them, then work out each pick from its spot
  const spots = new Map<string, Spot | null>(result.rows.map((r) => [r.player, { team: result.teams.indexOf(r.team), round: r.round }]));
  if (placement) {
    const taken = new Set<string>();
    for (const r of result.rows) {
      const spot = placement[r.player];
      if (spot === undefined) return { error: `${r.player} is missing from the board.` };
      if (r.captain && (!spot || spot.team !== spots.get(r.player)!.team || spot.round !== spots.get(r.player)!.round)) {
        return { error: `Captains stay in their spot (${r.player}).` };
      }
      if (spot) {
        if (
          !Number.isInteger(spot.team) ||
          spot.team < 0 ||
          spot.team >= s.teamCount ||
          !Number.isInteger(spot.round) ||
          spot.round < 1 ||
          spot.round > s.rounds
        ) {
          return { error: "A player was dropped outside the board." };
        }
        if (taken.has(spotKey(spot))) return { error: "Two players ended up in the same spot." };
        taken.add(spotKey(spot));
      }
      spots.set(r.player, spot);
    }
  }
  const undrafted = [...spots.values()].some((v) => !v);
  const shape = { teamCount: s.teamCount, rounds: s.rounds, format: s.format, reverseFinalRound: s.reverseFinalRound };

  const positionId = new Map(positions.map((p) => [p.name, p.id]));
  const payload = {
    league_id: league.id,
    name,
    slug,
    starts_on: starts,
    ends_on: ends,
    link_url: link.url,
    settings: {
      team_count: s.teamCount,
      rounds: s.rounds,
      format: s.format,
      reverse_final_round: s.reverseFinalRound,
      captain_on_team: s.captainOnTeam,
      // Undrafted players only fit "at least enough"
      count_mode: undrafted || formData.get("count_mode") === "at_least" ? "at_least" : "exact",
      order_mode: formData.get("order_mode") === "shuffle" ? "shuffle" : "fixed",
      positions_enabled: s.positionsEnabled,
    },
    limits: Object.entries(s.positionCounts).map(([pos, n]) => ({ position_id: positionId.get(pos), roster_count: n })),
    new_players: newPlayers,
    teams: result.teams.map((t, i) => ({ index: i, name: t, slot: i + 1 })),
    rows: result.rows.map((r) => {
      const spot = spots.get(r.player);
      return {
        // Undrafted: on the roster only (no pick)
        pick: spot ? overallPick(shape, spot) : null,
        round: spot?.round ?? null,
        team_index: spot?.team ?? null,
        ...refFor.get(nameKey(r.player)),
        position_id: r.position ? (positionId.get(r.position) ?? "") : "",
        captain: r.captain,
        // Matched players show their name on file; the column stays for future per-season names
        display_name: null,
      };
    }),
    links: result.links.map(([a, b]) => [refFor.get(nameKey(a)), refFor.get(nameKey(b))]),
  };

  const { error } = await createAdminClient().rpc("import_season", { p: payload });
  if (error) {
    return {
      error:
        error.code === "23505"
          ? `This league already has a season at /${league.slug}/${slug}. Pick another URL.`
          : error.code === "P0001"
            ? error.message
            : "The import failed; nothing was saved.",
    };
  }
  // Players this import added (names the league didn't have) start out inactive
  if (newPlayers.length) {
    await createAdminClient()
      .from("players")
      .update({ is_active: false })
      .eq("league_id", league.id)
      .in(
        "slug",
        newPlayers.map((p) => p.slug),
      );
  }
  // Starts with the league's logo; an old season's own logo can be set in its Draft settings
  const db = createAdminClient();
  const mode = String(formData.get("sponsors_mode") ?? "league");
  const sponsorsMode = ["none", "league", "add", "own"].includes(mode) ? mode : "league";
  const { data: imported } = await db
    .from("seasons")
    .update({ logo_path: league.logo_path, sponsors_mode: sponsorsMode, own_sponsors: sponsorsMode === "own" })
    .eq("league_id", league.id)
    .eq("slug", slug)
    .select("id")
    .maybeSingle<{ id: string }>();
  // It arrives locked: keeps the league's sponsors as they are today, like any locked season
  if (imported) await db.rpc("freeze_season_sponsors", { p_season: imported.id });
  redirect(`/${league.slug}/admin/seasons/${slug}`);
}
