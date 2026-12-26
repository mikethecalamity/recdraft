import type { Metadata } from "next";
import { allRows } from "@/lib/all-rows";
import { contactRules, missingContact, needsText } from "@/lib/contact-rules";
import { nameKey, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { requiredPlayerCount } from "@/lib/draft";
import { compareSeasons, loadSeason, loadSeasonData, playerName } from "@/lib/seasons";
import type { Season, SeasonPlayerRow } from "@/lib/types";
import { FillRoster } from "./fill-roster";
import { RosterEditor, type RosterDeals, type RosterPlayer } from "./roster-editor";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]/roster">): Promise<Metadata> {
  return leagueTitle(params, "Roster");
}

export default function RosterPage({ params }: PageProps<"/[league]/admin/seasons/[season]/roster">) {
  return (
    <Suspense fallback={<Page title="Roster">Loading…</Page>}>
      <Roster params={params} />
    </Suspense>
  );
}

async function Roster({ params }: { params: PageProps<"/[league]/admin/seasons/[season]/roster">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const data = await loadSeasonData(supabase, season);

  // Each player's most recent position in other seasons, as the default when checked in
  const [{ data: otherSeasons }, { data: history }, { data: contacts }] = await Promise.all([
    supabase.from("seasons").select("*").eq("league_id", league.id).neq("id", season.id).returns<Season[]>(),
    allRows((from, to) =>
      supabase
        .from("season_players")
        .select("season_id, player_id, position_id, seasons!inner(league_id)")
        .eq("seasons.league_id", league.id)
        .neq("season_id", season.id)
        .not("position_id", "is", null)
        .order("season_id")
        .order("player_id")
        .range(from, to)
        .returns<SeasonPlayerRow[]>(),
    ),
    allRows((from, to) =>
      supabase
        .from("player_contacts")
        .select("player_id, phone, email, players!inner(league_id)")
        .eq("players.league_id", league.id)
        .order("player_id")
        .range(from, to)
        .returns<{ player_id: string; phone: string | null; email: string | null }[]>(),
    ),
  ]);
  // Checking in needs the contact info the league asks for (Contact info in League settings)
  const rules = contactRules(league);
  const contactOf = new Map((contacts ?? []).map((c) => [c.player_id, c]));
  const missingFor = (id: string) => missingContact(rules, "player", contactOf.get(id));
  const sortedOthers = [...(otherSeasons ?? [])].sort(compareSeasons);
  const order = new Map(sortedOthers.map((s, i) => [s.id, i]));
  // "Last season": the latest one that starts before this one (or the latest at all if this one has no start)
  const before = sortedOthers.filter((s) => compareSeasons(s, season) < 0);
  const last = (before.length ? before : sortedOthers).at(-1);
  const newestFirst = sortedOthers
    .slice()
    .reverse()
    .map((s) => ({ id: s.id, name: s.name }));
  const lastPosition = new Map<string, { rank: number; position: string }>();
  for (const h of history ?? []) {
    const rank = order.get(h.season_id);
    if (rank === undefined || !h.position_id) continue;
    const prev = lastPosition.get(h.player_id);
    if (!prev || rank > prev.rank) lastPosition.set(h.player_id, { rank, position: h.position_id });
  }

  // Package deals: between regular players (any pairs, for imported seasons), and with captains
  const links: Record<string, string[]> = {};
  for (const l of data.links) (links[l.player_id] ??= []).push(l.partner_id);
  const captainOfTeam = new Map(data.teams.map((t) => [t.id, t.captain_player_id]));
  const deals: RosterDeals = {
    links,
    captainDeals: season.is_historical
      ? []
      : data.deals.map((d) => ({ teamId: d.team_id, captainId: captainOfTeam.get(d.team_id)!, playerId: d.player_id, round: d.round })),
    captains: season.is_historical
      ? []
      : data.teams.map((t) => ({ teamId: t.id, captainId: t.captain_player_id, round: season.captain_on_team ? t.captain_round : null })),
    rounds: season.rounds,
    editable: !season.archived_at && (season.is_historical || season.status === "setup"),
  };

  const inSeason = new Map(data.roster.map((r) => [r.player_id, r.position_id]));
  const captains = new Set(data.teams.map((t) => t.captain_player_id));

  const players: RosterPlayer[] = [...data.players.values()]
    // Inactive players can't be checked in; ones already on this season stay listed
    .filter((p) => p.is_active || inSeason.has(p.id))
    .map((p) => ({
      inactive: !p.is_active,
      id: p.id,
      name: playerName(p),
      sortKey: nameKey(p.first_name, p.last_name, nameSortOf(league)),
      included: inSeason.has(p.id),
      positionId: inSeason.has(p.id) ? (inSeason.get(p.id) ?? null) : (lastPosition.get(p.id)?.position ?? null),
      // Captains on their own team and package-deal partners must stay checked in
      needsContact: missingFor(p.id).length ? `/${league.slug}/admin/players/${p.id}` : undefined,
      needsWhat: missingFor(p.id).length ? `Needs ${needsText(missingFor(p.id))}` : undefined,
      lockedReason: captains.has(p.id) && season.captain_on_team ? "Captain" : undefined,
    }))
    .sort((a, b) => Number(b.included) - Number(a.included) || a.sortKey.localeCompare(b.sortKey));

  return (
    <Page title="Roster" back={{ href: `/${league.slug}/admin/seasons/${season.slug}`, label: season.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        Check in everyone playing this season{season.positions_enabled ? " and set their position for it" : ""}. Changes save as you go.
      </p>
      {season.archived_at && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          This season is archived, so it&apos;s read-only. Unarchive it to make changes.
        </p>
      )}
      <RosterEditor
        fill={
          <FillRoster
            leagueSlug={league.slug}
            seasonSlug={season.slug}
            last={last ? { id: last.id, name: last.name } : null}
            others={newestFirst}
            disabled={season.status !== "setup" || !!season.archived_at}
          />
        }
        // Remount when the saved roster or package deals change (e.g. paired players joining a captain's deals)
        key={JSON.stringify([data.roster.map((r) => `${r.player_id}:${r.position_id}`).sort(), data.deals, data.links])}
        leagueSlug={league.slug}
        seasonSlug={season.slug}
        initial={players}
        positions={data.positions}
        positionsEnabled={season.positions_enabled}
        limits={data.limits}
        teamCount={season.team_count}
        required={requiredPlayerCount(data.setup)}
        exact={season.count_mode === "exact"}
        coachIds={season.captain_on_team ? [] : [...captains]}
        locked={season.status !== "setup" || !!season.archived_at}
        deals={deals}
      />
    </Page>
  );
}
