import type { Metadata } from "next";
import { compareByName, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { loadSeason, loadSeasonData, playerName } from "@/lib/seasons";
import type { TeamDraft } from "./captains-editor";
import { CaptainsInOrder } from "./captains-in-order";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]/captains">): Promise<Metadata> {
  return leagueTitle(params, "Captains");
}

export default function CaptainsPage({ params }: PageProps<"/[league]/admin/seasons/[season]/captains">) {
  return (
    <Suspense fallback={<Page title="Captains">Loading…</Page>}>
      <Captains params={params} />
    </Suspense>
  );
}

async function Captains({ params }: { params: PageProps<"/[league]/admin/seasons/[season]/captains">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const data = await loadSeasonData(supabase, season);

  // By captain name (the league's first/last setting); the editor keeps this order while you work
  const sort = nameSortOf(league);
  const captainOf = (t: { captain_player_id: string }) => data.players.get(t.captain_player_id) ?? { first_name: "", last_name: "" };
  const byCaptain = [...data.teams].sort((a, b) => compareByName(captainOf(a), captainOf(b), sort));
  const teams: TeamDraft[] = byCaptain.map((t) => ({
    key: t.id,
    id: t.id,
    name: t.custom_name ? t.name : "",
    captainPlayerId: t.captain_player_id,
    captainRound: t.captain_round,
    color: t.color ?? null,
    pickMin: t.pick_min ?? null,
    pickMax: t.pick_max ?? null,
    deals: data.deals
      .filter((d) => d.team_id === t.id)
      .map((d) => ({ key: `${t.id}:${d.player_id}`, playerId: d.player_id, round: d.round, saved: d.player_id })),
  }));
  const used = new Set([...data.teams.map((t) => t.captain_player_id), ...data.deals.map((d) => d.player_id)]);
  const players = [...data.players.values()]
    // Inactive players can't be picked (ones already set up this season stay)
    .filter((p) => p.is_active || used.has(p.id))
    .sort((a, b) => compareByName(a, b, nameSortOf(league)))
    .map((p) => ({ id: p.id, name: playerName(p) }));

  return (
    <Page title="Captains" back={{ href: `/${league.slug}/admin/seasons/${season.slug}`, label: season.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        One team per captain.{" "}
        {season.captain_on_team
          ? "Captains play on their team in the round you choose, so they're picked from the Roster; the board fills them in automatically."
          : "Captains coach and don't take a roster spot, so any player in the league can captain (change this in Draft settings)."}{" "}
        Package-deal partners come from the Roster, and deals show on the Roster page too. Limit pick keeps a team to part of the draft
        order (for example picks 1–4): a shuffled order stays inside it, and a set order has to match it. Changes save as you go.
      </p>
      <CaptainsInOrder
        // Remount when the saved captains change, so a page restored from Next's cache never shows stale data
        editorKey={`${season.status}|${JSON.stringify(teams.map((t) => [t.id, t.captainPlayerId, t.captainRound, t.pickMin, t.pickMax, t.name, t.deals.map((d) => [d.playerId, d.round])]))}`}
        leagueSlug={league.slug}
        seasonSlug={season.slug}
        rounds={season.rounds}
        teamCount={season.team_count}
        captainOnTeam={season.captain_on_team}
        setupOpen={season.status === "setup" && !season.archived_at}
        drafting={season.status === "drafting" && !season.archived_at}
        readOnlyReason={season.archived_at ? "This season is archived, so it's read-only. Unarchive it to make changes." : undefined}
        initial={teams}
        players={players}
        rosterIds={data.roster.map((r) => r.player_id)}
        linkedIds={[...new Set(data.links.map((l) => l.player_id))]}
        rosterHref={`/${league.slug}/admin/seasons/${season.slug}/roster`}
      />
    </Page>
  );
}
