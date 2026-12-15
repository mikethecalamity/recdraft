import type { Metadata } from "next";
import { nameKey, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import type { Placement } from "@/lib/board-edit";
import { loadSeason, loadSeasonData, playerName } from "@/lib/seasons";
import { EditBoard } from "./edit-board";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]/board">): Promise<Metadata> {
  return leagueTitle(params, "Edit board");
}

export default function EditBoardPage({ params }: PageProps<"/[league]/admin/seasons/[season]/board">) {
  return (
    <Suspense fallback={<Page title="Edit board">Loading…</Page>}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: PageProps<"/[league]/admin/seasons/[season]/board">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  // Started drafts (running, done or locked); not while a package deal is waiting to be placed
  if (season.status === "setup" || season.pending_deal || season.archived_at || season.is_historical) notFound();
  const data = await loadSeasonData(supabase, season);

  const teams = [...data.teams].sort((a, b) => (a.draft_slot ?? 0) - (b.draft_slot ?? 0));
  const column = new Map(teams.map((t, i) => [t.id, i]));
  const positions = new Map(data.positions.map((p) => [p.id, p]));
  const positionOf = new Map(data.roster.map((r) => [r.player_id, r.position_id]));
  const lockedPlayers = new Set(data.picks.filter((p) => p.is_locked).map((p) => p.player_id));

  // Everyone on the roster: where they were picked, or Undrafted
  const placement: Placement = Object.fromEntries(data.roster.map((r) => [r.player_id, null]));
  for (const p of data.picks) placement[p.player_id] = { team: column.get(p.team_id)!, round: p.round };
  const players = Object.fromEntries(
    Object.keys(placement).map((id) => {
      const pos = season.positions_enabled ? positions.get(positionOf.get(id) ?? "") : undefined;
      // Only players who stay put get a ★ or 🔗
      const marker = !lockedPlayers.has(id)
        ? undefined
        : data.teams.some((t) => t.captain_player_id === id)
          ? ("captain" as const)
          : ("deal" as const);
      const p = data.players.get(id);
      const sortKey = nameKey(p?.first_name ?? "", p?.last_name ?? "", nameSortOf(league));
      return [id, { name: playerName(p), sortKey, color: pos?.color, note: pos?.name, locked: lockedPlayers.has(id), marker }];
    }),
  );

  return (
    <Page
      title="Edit board"
      back={
        season.status === "drafting"
          ? { href: `/${league.slug}/${season.slug}`, label: "Draft board" }
          : { href: `/${league.slug}/admin/seasons/${season.slug}`, label: season.name }
      }
    >
      {season.status === "drafting" && (
        <p className="-mt-2 text-sm text-amber-700 dark:text-amber-400">
          The draft is running. Saving puts the board back the way you leave it, and the next open spot goes on the clock.
        </p>
      )}
      <EditBoard
        leagueSlug={league.slug}
        seasonSlug={season.slug}
        shape={{
          teamCount: season.team_count,
          rounds: season.rounds,
          format: season.format,
          reverseFinalRound: season.reverse_final_round,
        }}
        teams={teams.map((t) => t.name)}
        players={players}
        initial={placement}
        positionsEnabled={season.positions_enabled}
        limits={Object.fromEntries(data.positions.map((p) => [p.name, data.limits[p.id] ?? 0]))}
      />
    </Page>
  );
}
