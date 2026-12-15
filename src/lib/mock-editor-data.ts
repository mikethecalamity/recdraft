import "server-only";
import { draftPool, lockedPlayers } from "./draft";
import { fitMock, type MockDraft, type MockPick } from "./mock";
import { nameKey, nameSortOf, type NameSort } from "./name-sort";
import { playerName, type SeasonData } from "./seasons";
import { createAdminClient } from "./supabase/server";
import { loadSortData } from "./sort-data";

type Db = ReturnType<typeof createAdminClient>;

/** Everything the mock-draft editor needs for a season's league mock (admins and guest links). */
export async function leagueMockEditor(db: Db, data: SeasonData, sort: NameSort = "first") {
  const { data: row } = await db
    .from("mock_drafts")
    .select("team_order, picks")
    .eq("season_id", data.season.id)
    .is("team_id", null)
    .maybeSingle<{ team_order: string[]; picks: MockPick[] }>();
  return { ...editorData(data, sort, row), sortData: await loadSortData(db, data, sort) };
}

/** The same for one person's own mock (a captain's, an invited person's or an admin's); ownerKey identifies whose. */
export async function mockEditorData(
  league: { name_sort?: string | null },
  data: SeasonData,
  ownerKey: string,
  saved: { team_order: string[]; picks: MockPick[] } | null,
) {
  const sort = nameSortOf(league);
  return { teamId: ownerKey, ...editorData(data, sort, saved), sortData: await loadSortData(createAdminClient(), data, sort) };
}

/** The editor's data without sorts (also the read-only view's) */
export function editorData(data: SeasonData, sort: NameSort, row: { team_order: string[]; picks: MockPick[] } | null) {
  const { season } = data;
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
          sortKey: nameKey(data.players.get(id)?.first_name ?? "", data.players.get(id)?.last_name ?? "", sort),
          color: pos?.color,
          note: pos?.name,
          locked: lockedIds.has(id),
          // Only players who stay put get a ★ or 🔗 (everyone else: none)
          ...(lockedIds.has(id) ? { marker: captains.has(id) ? ("captain" as const) : ("deal" as const) } : {}),
        },
      ];
    }),
  );
  return {
    initial,
    // For Draft mode's auto-fill (the real draft's "only one possible pick" rule)
    setup: data.setup,
    // With pick limits ("Picks 1–4"), which the mock's Random and Fixed orders keep to
    teams: data.teams
      .map((t) => ({ id: t.id, name: t.name, min: t.pick_min ?? null, max: t.pick_max ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    shape: { rounds: season.rounds, format: season.format, reverseFinalRound: season.reverse_final_round },
    players,
    locked,
    limits: season.positions_enabled ? Object.fromEntries(data.positions.map((p) => [p.name, data.limits[p.id] ?? 0])) : {},
  };
}

/** Saves the league mock (team_id null), fitted to the season as it is now. */
export async function saveLeagueMock(db: Db, data: SeasonData, order: string[], picks: MockPick[], userId: string | null) {
  const teamIds = data.teams.map((t) => t.id);
  if (order.length !== teamIds.length || new Set(order).size !== order.length || !order.every((id) => teamIds.includes(id))) {
    return { error: "The order must include every team exactly once." };
  }
  const fitted = fitMock(data.setup, { order, picks });
  const row = {
    season_id: data.season.id,
    team_id: null,
    team_order: fitted.order,
    picks: fitted.picks,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };
  const { data: existing } = await db
    .from("mock_drafts")
    .select("id")
    .eq("season_id", data.season.id)
    .is("team_id", null)
    .maybeSingle<{ id: string }>();
  const { error } = existing ? await db.from("mock_drafts").update(row).eq("id", existing.id) : await db.from("mock_drafts").insert(row);
  return error ? { error: "Couldn't save the mock draft." } : {};
}
