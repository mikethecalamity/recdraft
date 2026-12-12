import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { computeAnalytics, type Leader } from "@/lib/analytics";
import { compareSeasons, defaultTeamNamesById } from "@/lib/seasons";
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
  const [{ data: history }, { data: teamRows }] = ids.length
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
      ])
    : [{ data: [] }, { data: [] }];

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
    playerName: (id) => {
      const p = byId.get(id);
      return p ? `${p.first_name} ${p.last_name}`.trim() : "Unknown player";
    },
    positions: league.positions_enabled ? (positions ?? []).map((p) => ({ id: p.id, name: p.name, color: p.color })) : [],
  });
  const { totals } = stats;
  const noTitles = totals.champions === 0;

  return (
    <>
      <header className="space-y-1">
        <Link href={`/${league.slug}`} className="text-sm text-neutral-500 hover:underline">
          ← {league.name}
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight">Analytics</h1>
        <p className="text-sm text-neutral-500">
          Records and trends from every locked draft{noTitles ? "." : ", with 👑 for season champions."}
        </p>
      </header>

      {totals.seasons === 0 ? (
        <p className="rounded-xl border border-neutral-200 p-6 text-neutral-500 dark:border-neutral-800">
          Nothing to show yet. Stats appear once a draft is locked (or a past season is imported).
        </p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Total label="Seasons drafted" value={totals.seasons} />
            <Total label="Players" value={totals.players} />
            <Total label="Picks made" value={totals.picks} />
            <Total label="Champions crowned" value={totals.champions} />
          </section>

          <Section title="Player records">
            <Board title="Most seasons" leaders={stats.players.mostSeasons} />
            <Board title="Most championships" leaders={stats.players.mostTitles} empty="No champions picked yet" />
            <Board title="Best average draft spot" note="Two drafts or more" leaders={stats.players.bestAverage} />
            <Board title="Most first-round picks" leaders={stats.players.firstRounders} />
            <Board title="Most #1 overall picks" leaders={stats.players.numberOnes} />
            <Board title="Longest streak" leaders={stats.players.longestStreak} />
            <Board title="Played for the most captains" leaders={stats.players.mostCaptains} />
            <Board title="Biggest risers" note="Draft spot, one season to their next" leaders={stats.players.risers} />
            <Board title="Biggest drops" note="Draft spot, one season to their next" leaders={stats.players.fallers} />
          </Section>

          <Section title="Captains">
            <Board title="Most championships as captain" leaders={stats.captains.captainTitles} empty="No champions picked yet" />
            <Board title="Most times captain" leaders={stats.captains.mostCaptained} />
            <Board
              title="Favorite picks"
              note="Captain → the player they drafted most"
              leaders={stats.captains.favorites}
              empty="No repeat picks yet"
            />
            <Board
              title="Winning draft spot"
              note="Where each champion picked in round 1"
              leaders={stats.captains.winningSlots}
              empty="No champions picked yet"
            />
          </Section>

          <Section title="League">
            <Card title="New and returning players">
              <Returning rows={stats.league.returning} />
            </Card>
            {stats.league.positions.length > 0 && (
              <Card title="Positions" note="Average pick: lower means drafted earlier">
                <Positions rows={stats.league.positions} />
              </Card>
            )}
            <Board title="Best duos" note="Teammates the most seasons" leaders={stats.league.duos} empty="No repeat teammates yet" />
            <Board title="Winning duos" note="Won together the most" leaders={stats.league.winningDuos} empty="No pair has won twice yet" />
          </Section>
        </>
      )}
    </>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <p className="text-3xl font-extrabold tabular-nums">{value}</p>
      <p className="text-sm text-neutral-500">{label}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div>
        <h3 className="font-semibold">{title}</h3>
        {note && <p className="text-xs text-neutral-500">{note}</p>}
      </div>
      {children}
    </div>
  );
}

function Board({
  title,
  note,
  leaders,
  empty = "Not enough drafts yet",
}: {
  title: string;
  note?: string;
  leaders: Leader[];
  empty?: string;
}) {
  return (
    <Card title={title} note={note}>
      {leaders.length ? (
        <ol className="space-y-1.5 text-sm">
          {leaders.map((l, i) => (
            <li key={`${l.name}-${i}`} className="flex items-baseline gap-2">
              <span className="w-4 shrink-0 text-right text-xs text-neutral-400">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{l.name}</span>
                {l.detail && <span className="block text-xs text-neutral-500">{l.detail}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{l.value}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-neutral-400">{empty}</p>
      )}
    </Card>
  );
}

function Returning({ rows }: { rows: { season: string; returning: number; new: number }[] }) {
  const most = Math.max(...rows.map((r) => r.returning + r.new), 1);
  return (
    <div className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <div key={r.season} className="flex items-center gap-2">
          <span className="w-24 shrink-0 truncate text-xs text-neutral-500">{r.season}</span>
          <span className="flex h-4 flex-1 overflow-hidden rounded">
            <span className="bg-emerald-600" style={{ width: `${(100 * r.returning) / most}%` }} title={`${r.returning} returning`} />
            <span className="bg-sky-400" style={{ width: `${(100 * r.new) / most}%` }} title={`${r.new} new`} />
          </span>
          <span className="w-16 shrink-0 text-right text-xs tabular-nums text-neutral-500">
            {r.returning}+{r.new}
          </span>
        </div>
      ))}
      <p className="flex gap-4 pt-1 text-xs text-neutral-500">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Returning
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> New
        </span>
      </p>
    </div>
  );
}

function Positions({ rows }: { rows: { id: string; name: string; color: string; count: number; average: number }[] }) {
  const most = Math.max(...rows.map((r) => r.average), 1);
  return (
    <div className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <span className="flex w-24 shrink-0 items-center gap-1.5 truncate text-xs">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
            {r.name}
          </span>
          <span className="h-4 flex-1 overflow-hidden rounded bg-neutral-100 dark:bg-neutral-800">
            <span className="block h-full rounded" style={{ width: `${(100 * r.average) / most}%`, backgroundColor: r.color }} />
          </span>
          <span className="w-16 shrink-0 text-right text-xs tabular-nums text-neutral-500">#{r.average.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}
