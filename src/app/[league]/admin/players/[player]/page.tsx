import { Icon } from "@/components/icon";
import type { Metadata } from "next";
import { WithIcons } from "@/components/trophy";
import { nameColumns, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { findNameMatches, type NamedPlayer } from "@/lib/name-match";
import { compareSeasons, historyTeams } from "@/lib/seasons";
import { pickStats } from "@/lib/pick-stats";
import { PickStatsList } from "@/components/pick-stats";
import type { CustomField, PlayerWithContact, Position, Season } from "@/lib/types";
import { MergePlayer } from "./merge-player";
import { PlayerEditor } from "./player-editor";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/players/[player]">): Promise<Metadata> {
  return leagueTitle(params);
}

export default function PlayerPage({ params }: PageProps<"/[league]/admin/players/[player]">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <PlayerDetails params={params} />
      </Suspense>
    </main>
  );
}

type SeasonCol = Season;
type HistoryRow = {
  season_id: string;
  round: number | null;
  overall: number | null;
  position_id: string | null;
  team_name: string | null;
  is_captain: boolean;
};

async function PlayerDetails({ params }: { params: PageProps<"/[league]/admin/players/[player]">["params"] }) {
  const { league: leagueSlug, player: playerParam } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);

  // Player pages are addressed by id; old links with the player's slug (their name) still work
  const byId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(playerParam);
  const { data: player } = await supabase
    .from("players")
    .select("*, player_contacts(*)")
    .eq("league_id", league.id)
    .eq(byId ? "id" : "slug", playerParam)
    .maybeSingle<PlayerWithContact>();
  if (!player) notFound();
  if (!byId) redirect(`/${league.slug}/admin/players/${player.id}`);

  const [
    { data: fields },
    { data: positions },
    { data: seasons },
    { data: history },
    { data: everyone },
    { data: links },
    { data: rosters },
    { data: captained },
  ] = await Promise.all([
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
    supabase.from("positions").select("*").eq("league_id", league.id).returns<Position[]>(),
    supabase
      .from("seasons")
      .select("*")
      .eq("league_id", league.id)
      .order("starts_on", { ascending: true, nullsFirst: false })
      .order("name")
      .returns<SeasonCol[]>(),
    supabase
      .from("draft_history")
      .select("season_id, round, overall, position_id, team_name, is_captain")
      .eq("player_id", player.id)
      .returns<HistoryRow[]>(),
    supabase
      .from("players")
      .select("id, slug, first_name, last_name")
      .eq("league_id", league.id)
      .neq("id", player.id)
      .order(nameColumns(nameSortOf(league))[0])
      .order(nameColumns(nameSortOf(league))[1])
      .returns<(NamedPlayer & { id: string })[]>(),
    supabase
      .from("season_links")
      .select("season_id, partner_id")
      .eq("player_id", player.id)
      .returns<{ season_id: string; partner_id: string }[]>(),
    supabase
      .from("season_players")
      .select("season_id, position_id")
      .eq("player_id", player.id)
      .returns<{ season_id: string; position_id: string | null }[]>(),
    supabase.from("teams").select("season_id").eq("captain_player_id", player.id).returns<{ season_id: string }[]>(),
  ]);
  const others = everyone ?? [];
  const suggestions = findNameMatches(player.first_name, player.last_name, others);

  const positionsById = new Map((positions ?? []).map((p) => [p.id, p]));
  const historyBySeason = new Map((history ?? []).map((h) => [h.season_id, h]));
  // Most recent first
  const drafted = [...(seasons ?? [])]
    .sort(compareSeasons)
    .reverse()
    .flatMap((season) => {
      const h = historyBySeason.get(season.id);
      return h ? [{ season, h }] : [];
    });
  // Every season they were part of (checked in, or captaining), newest first
  const rosterPosition = new Map((rosters ?? []).map((r) => [r.season_id, r.position_id]));
  const captainIn = new Set((captained ?? []).map((t) => t.season_id));
  const memberOf = [...(seasons ?? [])]
    .sort(compareSeasons)
    .reverse()
    .filter((s) => rosterPosition.has(s.id) || captainIn.has(s.id));
  const teamInfo = await historyTeams(
    supabase,
    drafted.map((d) => d.season.id),
  );
  const partnerBySeason = new Map(
    (links ?? []).map((l) => {
      const p = others.find((o) => o.id === l.partner_id);
      return [l.season_id, p ? `${p.first_name} ${p.last_name}`.trim() : ""];
    }),
  );

  return (
    <>
      <a href={`/${league.slug}/admin/players`} className="text-sm text-neutral-500 hover:underline">
        ← Players
      </a>
      <PlayerEditor slug={league.slug} player={player} fields={fields ?? []}>
        <Card title="Info">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-neutral-500">Email</dt>
            <dd>{player.player_contacts?.email || "—"}</dd>
            <dt className="text-neutral-500">Phone</dt>
            <dd>{player.player_contacts?.phone || "—"}</dd>
            <dt className="text-neutral-500">Seasons</dt>
            <dd>
              {memberOf.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {memberOf.map((s) => {
                    const pos = rosterPosition.get(s.id) ? positionsById.get(rosterPosition.get(s.id)!) : undefined;
                    return (
                      <li key={s.id}>
                        <a
                          href={`/${league.slug}/admin/seasons/${s.slug}`}
                          title={[pos?.name, captainIn.has(s.id) && "Captain"].filter(Boolean).join(" · ") || undefined}
                          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-2.5 py-0.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                          style={pos ? { backgroundColor: `${pos.color}26`, borderColor: pos.color } : undefined}
                        >
                          {s.name}
                          {captainIn.has(s.id) && <span className="text-amber-500">★</span>}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                "—"
              )}
            </dd>
            {(fields ?? []).map((f) => (
              <Detail key={f.id} label={f.name} value={player.field_values[f.id]} />
            ))}
          </dl>
        </Card>
      </PlayerEditor>

      <Card title="Draft history">
        <PickStatsList
          stats={pickStats(
            drafted.map(({ season, h }) => ({
              season: season.name,
              round: h.round,
              overall: h.overall,
              wasCaptain: h.is_captain,
              hasPartner: !!partnerBySeason.get(season.id),
            })),
          )}
        />
        {drafted.length ? (
          <ul className="mt-3 space-y-1 text-sm">
            {drafted.map(({ season, h }) => {
              const pos = h.position_id ? positionsById.get(h.position_id) : undefined;
              const parts = [
                h.round ? `R${h.round}${h.overall ? ` (#${h.overall})` : ""}` : "—",
                // 🏆 (drawn as the trophy icon): that team won the season
                h.team_name && teamInfo.get(`${season.id}:${h.team_name}`)?.champion ? `${h.team_name} 🏆` : h.team_name,
                h.team_name ? teamInfo.get(`${season.id}:${h.team_name}`)?.captain : null,
              ].filter(Boolean);
              const partner = partnerBySeason.get(season.id);
              return (
                <li
                  key={season.id}
                  className="border-l-4 border-neutral-200 pl-2 dark:border-neutral-800"
                  style={pos ? { borderLeftColor: pos.color } : undefined}
                  title={pos?.name}
                >
                  <span className="font-medium">{season.name}</span>
                  <span className="text-neutral-500"> · </span>
                  <WithIcons text={parts.join(" · ")} />
                  {h.is_captain && (
                    <span className="ml-1 text-amber-500" title="Captain">
                      ★
                    </span>
                  )}
                  {partner && (
                    <span className="ml-1" title={`Package deal with ${partner}`}>
                      <Icon name="link" label={`Package deal with ${partner}`} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">No past drafts yet.</p>
        )}
      </Card>

      {others.length > 0 && (
        <Card title="Merge a duplicate">
          <MergePlayer
            slug={league.slug}
            playerId={player.id}
            playerName={`${player.first_name} ${player.last_name}`.trim()}
            suggestions={suggestions}
            others={others.map((o) => ({ slug: o.slug, name: `${o.first_name} ${o.last_name}`.trim() }))}
          />
        </Card>
      )}
    </>
  );
}

function Detail({ label, value }: { label: string; value: string | number | undefined }) {
  return (
    <>
      <dt className="text-neutral-500">{label}</dt>
      <dd>{value === undefined || value === "" ? "—" : value}</dd>
    </>
  );
}
