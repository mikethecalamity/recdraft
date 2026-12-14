import type { Metadata } from "next";
import { Tip } from "@/components/tip";
import { Trophy } from "@/components/trophy";
import { nameKey, nameSortOf } from "@/lib/name-sort";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { computeAnalytics } from "@/lib/analytics";
import { AnalyticsView } from "./view";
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
    supabase
      .from("players")
      .select("id, first_name, last_name")
      .eq("league_id", league.id)
      .returns<{ id: string; first_name: string; last_name: string }[]>(),
    supabase.from("positions").select("*").eq("league_id", league.id).order("sort_order").returns<Position[]>(),
  ]);
  const seasons = [...(seasonRows ?? [])].sort(compareSeasons);
  const ids = seasons.map((s) => s.id);
  const [{ data: history }, { data: teamRows }, { data: links }, { data: lockedPicks }] = ids.length
    ? await Promise.all([
        supabase
          .from("draft_history")
          .select("player_id, season_id, round, overall, position_id, team_name, is_captain")
          .in("season_id", ids)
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
  const stats = computeAnalytics({
    seasons: seasons.map((s) => ({ id: s.id, name: s.name })),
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
    sortKey: (id) => {
      const p = byId.get(id);
      return p ? nameKey(p.first_name, p.last_name, nameSortOf(league)) : id;
    },
    playerName: (id) => {
      const p = byId.get(id);
      return p ? `${p.first_name} ${shortLast ? lastInitial(p.last_name) : p.last_name}`.trim() : "Unknown player";
    },
    positions: league.positions_enabled ? (positions ?? []).map((p) => ({ id: p.id, name: p.name, color: p.color })) : [],
  });
  const { totals } = stats;
  // "(since May 2022)": the first season that has draft history
  const drafted = new Set((history ?? []).map((h) => h.season_id));
  const first = seasons.find((s) => drafted.has(s.id));
  const since = first?.starts_on
    ? new Date(`${first.starts_on}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : first?.name;
  const noTitles = totals.champions === 0;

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

      {totals.seasons === 0 ? (
        <p className="rounded-xl border border-neutral-200 p-6 text-neutral-500 dark:border-neutral-800">
          Nothing to show yet. Stats appear once a draft is locked (or a past season is imported).
        </p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Total label="Seasons drafted" value={totals.seasons} tip={stats.totalsTips.seasons} />
            <Total label="Players" value={totals.players} />
            <Total label="Picks made" value={totals.picks} />
            <Total label="Champions crowned" value={totals.champions} tip={stats.totalsTips.champions} />
          </section>

          <AnalyticsView stats={stats} />
        </>
      )}
    </>
  );
}

function Total({ label, value, tip }: { label: string; value: number; tip?: string[] }) {
  return (
    <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <p className="text-3xl font-extrabold tabular-nums">
        <Tip lines={tip} align="left">
          {value}
        </Tip>
      </p>
      <p className="text-sm text-neutral-500">{label}</p>
    </div>
  );
}
