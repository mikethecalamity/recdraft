import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { draftPool, lockedPlayers } from "@/lib/draft";
import { fitMock, type MockDraft, type MockPick } from "@/lib/mock";
import { captainContactProblems, loadSeason, loadSeasonData, playerName, seasonProblems } from "@/lib/seasons";
import { AdminMockEditor } from "./admin-mock-editor";

export default function MockDraftPage({ params }: PageProps<"/[league]/admin/seasons/[season]/mock">) {
  return (
    <Suspense fallback={<Page title="Mock draft">Loading…</Page>}>
      <Mock params={params} />
    </Suspense>
  );
}

async function Mock({ params }: { params: PageProps<"/[league]/admin/seasons/[season]/mock">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const back = `/${league.slug}/admin/seasons/${season.slug}`;
  // Mocks are for before the draft; after that the saved one is just shown on the board
  if (season.status !== "setup") redirect(back);
  const data = await loadSeasonData(supabase, season);
  const problems = [
    ...seasonProblems(data),
    ...(await captainContactProblems(
      supabase,
      data.teams.map((t) => t.captain_player_id),
      data.players,
    )),
  ];

  if (problems.length) {
    return (
      <Page title="Mock draft" back={{ href: back, label: season.name }}>
        <p className="text-sm text-amber-700 dark:text-amber-400">Fix the season setup first: {problems[0]}</p>
      </Page>
    );
  }

  const { data: row } = await supabase
    .from("mock_drafts")
    .select("team_order, picks")
    .eq("season_id", season.id)
    .is("team_id", null)
    .maybeSingle<{ team_order: string[]; picks: MockPick[] }>();
  const initial: MockDraft | null = row ? fitMock(data.setup, { order: row.team_order, picks: row.picks }) : null;

  const positions = new Map(data.positions.map((p) => [p.id, p]));
  const positionOf = new Map(data.roster.map((r) => [r.player_id, r.position_id]));
  const locked = lockedPlayers(data.setup);
  const captains = new Set(data.teams.map((t) => t.captain_player_id));
  const lockedIds = new Set(locked.map((l) => l.playerId));
  const ids = [...new Set([...draftPool(data.setup), ...lockedIds])];
  const players = Object.fromEntries(
    ids.map((id) => {
      const pos = season.positions_enabled ? positions.get(positionOf.get(id) ?? "") : undefined;
      return [
        id,
        {
          name: playerName(data.players.get(id)),
          color: pos?.color,
          note: pos?.name,
          locked: lockedIds.has(id),
          marker: captains.has(id) ? ("captain" as const) : ("deal" as const),
        },
      ];
    }),
  );

  return (
    <Page title={row ? "Edit mock draft" : "Add mock draft"} back={{ href: back, label: season.name }}>
      <AdminMockEditor
        leagueSlug={league.slug}
        seasonSlug={season.slug}
        teams={data.teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name))}
        shape={{ rounds: season.rounds, format: season.format, reverseFinalRound: season.reverse_final_round }}
        players={players}
        locked={locked}
        limits={season.positions_enabled ? Object.fromEntries(data.positions.map((p) => [p.name, data.limits[p.id] ?? 0])) : {}}
        initial={initial}
      />
    </Page>
  );
}
