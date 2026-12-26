import type { Metadata } from "next";
import { Trophy } from "@/components/trophy";
import { allRows } from "@/lib/all-rows";
import { nameKey, nameSortOf } from "@/lib/name-sort";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AnalyticsExplorer, type AnalyticsData } from "./explorer";
import { compareSeasons, defaultTeamNamesById, lastInitial } from "@/lib/seasons";
import { getViewer } from "@/lib/viewer";
import { createClient } from "@/lib/supabase/server";
import { leagueTitle } from "@/lib/titles";
import type { League, Position, Season } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/[league]/analytics">): Promise<Metadata> {
  return leagueTitle(params, "Analytics");
}

/** League records and trends from every drafted season the visitor can see. */
export default function AnalyticsPage({ params }: PageProps<"/[league]/analytics">) {
  return (
    <main className="mx-auto w-full max-w-4xl space-y-8 px-4 py-10">
      <Suspense fallback={<p className="text-neutral-500">Crunching the numbers…</p>}>
        <Analytics params={params} />
      </Suspense>
    </main>
  );
}

async function Analytics({ params }: { params: PageProps<"/[league]/analytics">["params"] }) {
  const { league: slug } = await params;
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("*").eq("slug", slug).maybeSingle<League>();
  if (!league) notFound();

  // League privacy: the public sees "Bob R." (admins see full names)
  const shortLast = league.public_last_names === false && !(await getViewer(league.id, [])).isAdmin;

  // Visibility rules apply: private seasons only count for the league's admins
  const [{ data: seasonRows }, { data: players }, { data: positions }] = await Promise.all([
    supabase.from("seasons").select("*").eq("league_id", league.id).returns<Season[]>(),
    allRows((from, to) =>
      supabase
        .from("players")
        .select("id, first_name, last_name, is_active")
        .eq("league_id", league.id)
        .order("id")
        .range(from, to)
        .returns<{ id: string; first_name: string; last_name: string; is_active: boolean }[]>(),
    ),
    supabase.from("positions").select("*").eq("league_id", league.id).order("sort_order").returns<Position[]>(),
  ]);
  const seasons = [...(seasonRows ?? [])].sort(compareSeasons);
  const ids = seasons.map((s) => s.id);
  const [{ data: history }, { data: teamRows }, { data: links }, { data: lockedPicks }] = ids.length
    ? await Promise.all([
        allRows((from, to) =>
          supabase
            .from("draft_history")
            .select("player_id, season_id, round, overall, position_id, team_name, is_captain")
            .in("season_id", ids)
            .order("player_id")
            .order("season_id")
            .range(from, to)
            .returns<
              {
                player_id: string;
                season_id: string;
                round: number | null;
                overall: number | null;
                position_id: string | null;
                team_name: string | null;
                is_captain: boolean;
              }[]
            >(),
        ),
        supabase
          .from("teams")
          .select("id, season_id, name, captain_player_id, draft_slot")
          .in("season_id", ids)
          .returns<{ id: string; season_id: string; name: string | null; captain_player_id: string; draft_slot: number | null }[]>(),
        supabase
          .from("season_links")
          .select("season_id, player_id, partner_id")
          .in("season_id", ids)
          .returns<{ season_id: string; player_id: string; partner_id: string }[]>(),
        // Set before the draft (captains, package deals): not "taken" by anyone
        supabase
          .from("picks")
          .select("season_id, player_id")
          .in("season_id", ids)
          .eq("is_locked", true)
          .returns<{ season_id: string; player_id: string | null }[]>(),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const byId = new Map((players ?? []).map((p) => [p.id, p]));
  const champions = new Set(seasons.map((s) => s.champion_team_id).filter(Boolean));
  const defaults = new Map<string, string>();
  for (const s of seasons) {
    defaultTeamNamesById(
      (teamRows ?? []).filter((t) => t.season_id === s.id),
      (id) => byId.get(id),
    ).forEach((v, k) => defaults.set(k, v));
  }
  const drafted = new Set((history ?? []).map((h) => h.season_id));
  const data: AnalyticsData = {
    seasons: seasons.filter((s) => drafted.has(s.id)).map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
    history: (history ?? []).map((h) => ({
      playerId: h.player_id,
      seasonId: h.season_id,
      round: h.round,
      overall: h.overall,
      positionId: h.position_id,
      teamName: h.team_name,
      isCaptain: h.is_captain,
    })),
    teams: (teamRows ?? []).map((t) => ({
      seasonId: t.season_id,
      name: t.name || defaults.get(t.id) || "",
      captainId: t.captain_player_id,
      draftSlot: t.draft_slot,
      champion: champions.has(t.id),
    })),
    links: (links ?? []).map((l) => ({ seasonId: l.season_id, a: l.player_id, b: l.partner_id })),
    locked: (lockedPicks ?? []).filter((l) => l.player_id).map((l) => ({ seasonId: l.season_id, playerId: l.player_id! })),
    active: (players ?? []).filter((p) => p.is_active).map((p) => p.id),
    keys: Object.fromEntries((players ?? []).map((p) => [p.id, nameKey(p.first_name, p.last_name, nameSortOf(league))])),
    names: Object.fromEntries(
      (players ?? []).map((p) => [p.id, `${p.first_name} ${shortLast ? lastInitial(p.last_name) : p.last_name}`.trim()]),
    ),
    positions: league.positions_enabled ? (positions ?? []).map((p) => ({ id: p.id, name: p.name, color: p.color })) : [],
  };
  // "(since May 2022)": the first season that has draft history
  const first = seasons.find((s) => drafted.has(s.id));
  const since = first?.starts_on
    ? new Date(`${first.starts_on}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : first?.name;
  const noTitles = champions.size === 0;

  return (
    <>
      <header className="space-y-1">
        <Link href={`/${league.slug}`} className="text-sm text-neutral-500 hover:underline">
          ← {league.name}
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Analytics {since && <span className="text-base font-normal italic text-neutral-500">(since {since})</span>}
        </h1>
        <p className="text-sm text-neutral-500">
          Records and trends from every locked draft
          {noTitles ? (
            "."
          ) : (
            <>
              , with <Trophy /> for season champions.
            </>
          )}
        </p>
      </header>

      {data.seasons.length === 0 ? (
        <p className="rounded-xl border border-neutral-200 p-6 text-neutral-500 dark:border-neutral-800">
          Nothing to show yet. Stats appear once a draft is locked (or a past season is imported).
        </p>
      ) : (
        <AnalyticsExplorer data={data} />
      )}
    </>
  );
}
