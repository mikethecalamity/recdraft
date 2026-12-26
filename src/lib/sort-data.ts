import "server-only";
import { allRows } from "./all-rows";
/**
 * What the Players tab and mock draft editors sort by: Average pick, xRank and Sortable custom fields.
 */
import type { Board } from "./board";
import { lockedPlayers } from "./draft";
import { fitMock, mockBoard, type MockPick } from "./mock";
import { nameKey, type NameSort } from "./name-sort";
import { pickStats } from "./pick-stats";
import { compareSeasons, type SeasonData } from "./seasons";
import { createAdminClient as admin, type createClient } from "./supabase/server";
import type { createAdminClient } from "./supabase/server";
import type { CustomField, Season } from "./types";
import { OTHER_MOCK_WEIGHT, xRanks } from "./xrank";
import { officialMock } from "./official-mock";

type Db = Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient>;

/** One earlier draft for a player (most recent first in lists) */
export interface PastPick {
  seasonId: string;
  round: number | null;
  overall: number | null;
  wasCaptain: boolean;
  /** In a package deal that season */
  partner: boolean;
}

/** Sort options and values for a season's players (sent to the browser) */
export interface SortData {
  /** Some of this season's players were drafted before (Average pick and xRank show only then) */
  pickHistory: boolean;
  /** Player → average overall pick (recency-weighted) */
  avg: Record<string, number>;
  /** Player → xRank (1 = expected first) */
  xrank: Record<string, number>;
  /** Custom fields marked Sortable */
  fields: { id: string; name: string; type: CustomField["type"] }[];
  /** Player → field id → value */
  values: Record<string, Record<string, string>>;
}

/** Everything sorting needs, for the mock draft editors (the board builds the same from its own data). */
export async function loadSortData(db: Db, data: SeasonData, sort: NameSort): Promise<SortData> {
  const { season } = data;
  const ids = [...new Set([...data.roster.map((r) => r.player_id), ...data.teams.map((t) => t.captain_player_id)])];
  const [{ data: seasons }, { data: fields }] = await Promise.all([
    db.from("seasons").select("*").eq("league_id", season.league_id).returns<Season[]>(),
    db.from("custom_fields").select("*").eq("league_id", season.league_id).order("sort_order").returns<CustomField[]>(),
  ]);
  const order = [...(seasons ?? [])].sort(compareSeasons);
  const index = new Map(order.map((s, i) => [s.id, i]));
  const before = new Set(order.filter((s) => (index.get(s.id) ?? 0) < (index.get(season.id) ?? 0)).map((s) => s.id));
  const [{ data: rows }, { data: links }] =
    ids.length && before.size
      ? await Promise.all([
          allRows((from, to) =>
            db
              .from("draft_history")
              .select("player_id, season_id, round, overall, is_captain")
              .in("player_id", ids)
              .order("player_id")
              .order("season_id")
              .range(from, to)
              .returns<{ player_id: string; season_id: string; round: number | null; overall: number | null; is_captain: boolean }[]>(),
          ),
          db.from("season_links").select("season_id, player_id").in("player_id", ids).returns<{ season_id: string; player_id: string }[]>(),
        ])
      : [{ data: [] }, { data: [] }];
  const dealt = new Set((links ?? []).map((l) => `${l.season_id}:${l.player_id}`));
  const history = new Map<string, PastPick[]>();
  for (const r of (rows ?? []).filter((r) => before.has(r.season_id))) {
    const list = history.get(r.player_id) ?? [];
    list.push({
      seasonId: r.season_id,
      round: r.round,
      overall: r.overall,
      wasCaptain: r.is_captain,
      partner: dealt.has(`${r.season_id}:${r.player_id}`),
    });
    history.set(r.player_id, list);
  }
  for (const list of history.values()) list.sort((a, b) => (index.get(b.seasonId) ?? 0) - (index.get(a.seasonId) ?? 0));

  const avg: Record<string, number> = {};
  for (const [id, list] of history) {
    const st = pickStats(
      list.map((h) => ({ season: h.seasonId, round: h.round, overall: h.overall, wasCaptain: h.wasCaptain, hasPartner: h.partner })),
    );
    if (st) avg[id] = st.average.overall;
  }
  const pickHistory = Object.keys(avg).length > 0;
  const sortKeys = new Map(
    ids.map((id) => [id, nameKey(data.players.get(id)?.first_name ?? "", data.players.get(id)?.last_name ?? "", sort)]),
  );
  let xrank: Record<string, number> = {};
  if (pickHistory && data.teams.length) {
    const official = await officialMock(season);
    const board = official
      ? { board: mockBoard(data.setup, fitMock(data.setup, { order: official.team_order, picks: official.picks })) }
      : null;
    xrank = await computeXRanks(db, season.id, data, history, sortKeys, board, official?.picks ?? null);
  }
  const sortable = (fields ?? []).filter((f) => f.sortable);
  const values: SortData["values"] = {};
  for (const id of ids) {
    const p = data.players.get(id);
    if (!p) continue;
    const v: Record<string, string> = {};
    for (const f of sortable) if (p.field_values[f.id] !== undefined && p.field_values[f.id] !== "") v[f.id] = String(p.field_values[f.id]);
    values[id] = v;
  }
  return { pickHistory, avg, xrank, fields: sortable.map((f) => ({ id: f.id, name: f.name, type: f.type })), values };
}

/** Every spot filled (captains and package deals count): only finished mocks count toward xRank */
export function mockFinished(data: SeasonData, picks: MockPick[]): boolean {
  const spots = data.teams.length * data.setup.settings.rounds;
  return spots > 0 && picks.length + lockedPlayers(data.setup).length >= spots;
}

/** xRank for this season's players: past drafts, the official mock and people's own mocks. */
export async function computeXRanks(
  supabase: Db,
  seasonId: string,
  data: SeasonData,
  history: Map<string, PastPick[]>,
  sortKeys: Map<string, string>,
  official: { board: Board } | null,
  officialPicks: MockPick[] | null,
): Promise<Record<string, number>> {
  // How many were drafted in each earlier season (a pick's share of its draft)
  const pastSeasons = [...new Set([...history.values()].flatMap((h) => h.map((x) => x.seasonId)))];
  const { data: sizes } = pastSeasons.length
    ? await allRows((from, to) =>
        supabase
          .from("draft_history")
          .select("season_id, overall, round")
          .in("season_id", pastSeasons)
          .not("overall", "is", null)
          .order("player_id")
          .order("season_id")
          .range(from, to)
          .returns<{ season_id: string; overall: number; round: number | null }[]>(),
      )
    : { data: [] };
  const drafted = new Map<string, number>();
  const roundsIn = new Map<string, number>();
  for (const r of sizes ?? []) {
    drafted.set(r.season_id, Math.max(drafted.get(r.season_id) ?? 0, r.overall));
    roundsIn.set(r.season_id, Math.max(roundsIn.get(r.season_id) ?? 0, r.round ?? 0));
  }

  const spotsOf = (board: Board) => {
    const cells = board.grid.flat();
    return { spots: new Map(cells.filter((c) => c.playerId).map((c) => [c.playerId!, c.overall])), size: cells.length };
  };
  // Captains' own mocks, leaving out copies of the official mock nobody changed
  const { data: theirs } = await admin()
    .from("mock_drafts")
    .select("team_order, picks")
    .eq("season_id", seasonId)
    .not("team_id", "is", null)
    .returns<{ team_order: string[]; picks: MockPick[] }[]>();
  const same = (a: MockPick[], b: MockPick[] | null) => !!b && JSON.stringify(a) === JSON.stringify(b);
  // Admins' own mocks count like captains'; invited people's count less
  const { data: others } = await admin()
    .from("personal_mocks")
    .select("id, kind, trusted, team_order, picks")
    .eq("season_id", seasonId)
    .returns<{ id: string; kind: "guest" | "admin"; trusted: boolean; team_order: string[]; picks: MockPick[] }[]>();
  // The promoted one already counts as the official mock
  const { data: seasonRow } = await admin()
    .from("seasons")
    .select("official_mock_id")
    .eq("id", seasonId)
    .maybeSingle<{ official_mock_id: string | null }>();
  const ownOthers = (others ?? []).filter((m) => m.id !== seasonRow?.official_mock_id);
  const own = (rows: { team_order: string[]; picks: MockPick[] }[], weight: number) =>
    rows
      .filter((m) => m.team_order.length && mockFinished(data, m.picks) && !same(m.picks, officialPicks))
      .map((m) => ({ ...spotsOf(mockBoard(data.setup, fitMock(data.setup, { order: m.team_order, picks: m.picks }))), weight }));
  // Captains', admins' and trusted mocks count fully; other invited people's and guests' count less
  const captains = [
    ...own(theirs ?? [], 1),
    ...own(
      ownOthers.filter((m) => m.kind === "admin" || m.trusted),
      1,
    ),
    ...own(
      ownOthers.filter((m) => m.kind === "guest" && !m.trusted),
      OTHER_MOCK_WEIGHT,
    ),
  ];

  // Captains and package deals sit in a set round: use the middle of that round as their spot
  const teamCount = data.teams.length;
  const draftSize = teamCount * data.setup.settings.rounds;
  const fixed = new Map(
    lockedPlayers(data.setup).map((l) => [
      l.playerId,
      draftSize ? Math.min(1, ((l.round - 1) * teamCount + (teamCount + 1) / 2) / draftSize) : 0,
    ]),
  );
  const pool = [...new Set([...data.roster.map((r) => r.player_id), ...fixed.keys()])].filter((id) => sortKeys.has(id));
  const ranks = xRanks({
    players: pool.map((id) => ({ id, sortKey: sortKeys.get(id)! })),
    fixed,
    history: new Map(
      pool.map((id) => [
        id,
        (history.get(id) ?? [])
          .filter((h) => h.overall && drafted.get(h.seasonId))
          .map((h) => ({
            overall: h.overall!,
            drafted: drafted.get(h.seasonId)!,
            round: h.round ?? undefined,
            rounds: roundsIn.get(h.seasonId) || undefined,
            // Round set ahead: a captain, or in a package deal
            locked: h.wasCaptain || !!h.partner,
          })),
      ]),
    ),
    official: official && officialPicks && mockFinished(data, officialPicks) ? spotsOf(official.board) : null,
    captains,
  });
  return Object.fromEntries(ranks);
}
