import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { findNameMatches, type NamedPlayer } from "@/lib/name-match";
import type { CustomField, PlayerWithContact, Position } from "@/lib/types";
import { MergePlayer } from "./merge-player";
import { PlayerEditor } from "./player-editor";

export default function PlayerPage({ params }: PageProps<"/admin/[league]/players/[player]">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <PlayerDetails params={params} />
      </Suspense>
    </main>
  );
}

type SeasonCol = { id: string; name: string; starts_on: string | null };
type HistoryRow = {
  season_id: string;
  round: number | null;
  overall: number | null;
  position_id: string | null;
  team_name: string | null;
  is_captain: boolean;
};

async function PlayerDetails({ params }: { params: PageProps<"/admin/[league]/players/[player]">["params"] }) {
  const { league: leagueSlug, player: playerSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);

  const { data: player } = await supabase
    .from("players")
    .select("*, player_contacts(*)")
    .eq("league_id", league.id)
    .eq("slug", playerSlug)
    .maybeSingle<PlayerWithContact>();
  if (!player) notFound();

  const [{ data: fields }, { data: positions }, { data: seasons }, { data: history }, { data: everyone }, { data: links }] = await Promise.all([
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
    supabase.from("positions").select("*").eq("league_id", league.id).returns<Position[]>(),
    supabase
      .from("seasons")
      .select("id, name, starts_on")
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
      .order("first_name")
      .order("last_name")
      .returns<(NamedPlayer & { id: string })[]>(),
    supabase
      .from("season_links")
      .select("season_id, partner_id")
      .eq("player_id", player.id)
      .returns<{ season_id: string; partner_id: string }[]>(),
  ]);
  const others = everyone ?? [];
  const suggestions = findNameMatches(player.first_name, player.last_name, others);

  const positionsById = new Map((positions ?? []).map((p) => [p.id, p]));
  const historyBySeason = new Map((history ?? []).map((h) => [h.season_id, h]));
  const partnerBySeason = new Map(
    (links ?? []).map((l) => {
      const p = others.find((o) => o.id === l.partner_id);
      return [l.season_id, p ? `${p.first_name} ${p.last_name}`.trim() : ""];
    }),
  );

  return (
    <>
      <a href={`/admin/${league.slug}/players`} className="text-sm text-neutral-500 hover:underline">
        ← Players
      </a>
      <PlayerEditor slug={league.slug} player={player} fields={fields ?? []}>
        <Card title="Info">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-neutral-500">Email</dt>
            <dd>{player.player_contacts?.email || "—"}</dd>
            <dt className="text-neutral-500">Phone</dt>
            <dd>{player.player_contacts?.phone || "—"}</dd>
            {(fields ?? []).map((f) => (
              <Detail key={f.id} label={f.name} value={player.field_values[f.id]} />
            ))}
          </dl>
        </Card>
      </PlayerEditor>

      <Card title="Draft history">
        {seasons?.length ? (
          <div className="-mx-1 overflow-x-auto px-1">
            <div className="flex gap-2">
              {seasons.map((s) => {
                const h = historyBySeason.get(s.id);
                const pos = h?.position_id ? positionsById.get(h.position_id) : undefined;
                return (
                  <div key={s.id} className="w-28 shrink-0 overflow-hidden rounded-lg border border-neutral-200 text-center text-sm dark:border-neutral-800">
                    <div className="truncate bg-neutral-100 px-2 py-1 text-xs font-medium dark:bg-neutral-800" title={s.name}>
                      {s.name}
                    </div>
                    {h ? (
                      <div className="px-2 py-2" style={pos ? { backgroundColor: `${pos.color}26`, borderTop: `3px solid ${pos.color}` } : undefined}>
                        <div className="font-semibold">
                          Round {h.round ?? "?"}
                          {h.is_captain && (
                            <span className="ml-1 text-amber-500" title="Captain">
                              ★
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-neutral-500">
                          {h.overall ? `Pick ${h.overall}` : ""}
                          {pos ? ` · ${pos.name}` : ""}
                        </div>
                        {h.team_name && <div className="truncate text-xs text-neutral-500">{h.team_name}</div>}
                        {partnerBySeason.get(s.id) && (
                          <div className="truncate text-xs text-neutral-500" title={`Package deal with ${partnerBySeason.get(s.id)}`}>
                            🔗 {partnerBySeason.get(s.id)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="px-2 py-4 text-neutral-400">—</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-sm text-neutral-500">No seasons yet. Their round and pick will show here after each draft.</p>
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
