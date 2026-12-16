"use client";

import { useEffect, useMemo, useState } from "react";
import type { BoardData, BoardPlayer } from "../../../lib/board-data";
import { buildPickOrder, simulateByRank } from "../../../lib/draft";
import { firstNameKey, lastNameKey, leagueAz } from "../../../lib/name-order";

/** How a list of players is ordered. "field:<id>": a custom field marked Sortable; "queue": the captain's queue first */
export type PlayerSort = "position" | "first" | "last" | "avg" | "xrank" | "queue" | `field:${string}`;

/** Average pick in earlier drafts; players with none use their spot in the league's mock draft, if there is one */
export function expectedSpots(data: BoardData, averageOf: (p: BoardPlayer) => number | undefined) {
  const mockSpot = new Map((data.mock?.board.grid.flat() ?? []).filter((c) => c.playerId).map((c) => [c.playerId!, c.overall]));
  const expected = new Map<string, { n: number; label: string }>();
  for (const p of Object.values(data.players)) {
    const avg = averageOf(p);
    if (avg !== undefined) expected.set(p.id, { n: avg, label: `avg #${avg}` });
    else if (mockSpot.has(p.id)) expected.set(p.id, { n: mockSpot.get(p.id)!, label: `mock #${mockSpot.get(p.id)}` });
  }
  return expected;
}

const fieldValue = (p: BoardPlayer, name: string) => p.info.find((i) => i.label === name)?.value ?? "";

/**
 * Orders players by `sort`. Ties (and "position", which groups elsewhere) fall back to the league's
 * name order. "queue": the captain's queue in their order, then everyone else.
 */
export function comparePlayers(
  data: BoardData,
  sort: PlayerSort,
  expected: Map<string, { n: number }>,
  queueRank: (id: string) => number | null = () => null,
) {
  const sortField = sort.startsWith("field:") ? data.fields.find((f) => f.id === sort.slice(6)) : undefined;
  // Sortable custom field: numbers high to low (ratings like DUPR), text A–Z; blanks last
  const byField = (a: BoardPlayer, b: BoardPlayer) => {
    if (!sortField) return 0;
    const x = fieldValue(a, sortField.name);
    const y = fieldValue(b, sortField.name);
    if (!x || !y) return Number(!x) - Number(!y);
    if (sortField.type === "number") return (Number(y) || 0) - (Number(x) || 0);
    return x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
  };
  return (a: BoardPlayer, b: BoardPlayer) =>
    (sort === "queue" ? (queueRank(a.id) ?? Infinity) - (queueRank(b.id) ?? Infinity) : 0) ||
    (sort === "avg" ? (expected.get(a.id)?.n ?? Infinity) - (expected.get(b.id)?.n ?? Infinity) : 0) ||
    (sort === "xrank" ? (data.xrank[a.id] ?? Infinity) - (data.xrank[b.id] ?? Infinity) : 0) ||
    byField(a, b) ||
    (sort === "first" ? firstNameKey(a.name).localeCompare(firstNameKey(b.name)) : 0) ||
    (sort === "last" ? lastNameKey(a.name).localeCompare(lastNameKey(b.name)) : 0) ||
    a.sortKey.localeCompare(b.sortKey);
}

/** The sorts this list offers, in menu order */
export function sortChoices(data: BoardData, opts: { position: boolean; queue: boolean }): { value: PlayerSort; label: string }[] {
  return [
    ...(opts.queue ? [{ value: "queue" as const, label: "My queue" }] : []),
    ...(opts.position && data.positions.length ? [{ value: "position" as const, label: "By position" }] : []),
    { value: "first", label: "A–Z (first name)" },
    { value: "last", label: "A–Z (last name)" },
    // Only when some of these players were drafted in an earlier season
    ...(data.pickHistory
      ? [
          { value: "avg" as const, label: "Average pick" },
          { value: "xrank" as const, label: "xRank" },
        ]
      : []),
    ...data.fields.filter((f) => f.sortable).map((f) => ({ value: `field:${f.id}` as const, label: f.name })),
  ];
}

/** A sort choice remembered on this device under `storageKey` (falls back to `initial` when it no longer applies) */
export function useRememberedSort(storageKey: string, initial: PlayerSort, allowed: PlayerSort[]) {
  const [sort, setSort] = useState<PlayerSort>(initial);
  const ok = allowed.join("|");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey) as PlayerSort | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved choice is only readable in the browser
      if (saved && ok.split("|").includes(saved)) setSort(saved);
    } catch {}
  }, [storageKey, ok]);
  const choose = (v: PlayerSort) => {
    setSort(v);
    try {
      window.localStorage.setItem(storageKey, v);
    } catch {}
  };
  return [allowed.includes(sort) ? sort : initial, choose] as const;
}

/** The league's default name sort (first or last), or By position when the season has positions */
export function defaultSort(data: BoardData, withPosition: boolean): PlayerSort {
  const any = Object.values(data.players)[0];
  return withPosition && data.positions.length ? "position" : leagueAz(any?.name ?? "", any?.sortKey);
}

/**
 * Captains during a live draft: plays the rest of the draft as if every team takes the best-ranked
 * player it can still use (positions and package deals count). `mine`: the player expected at each of
 * the captain's picks (→ that pick's number); `takenAt`: the pick each player is expected to go at;
 * `next`: the captain's next pick. Worked out on the phone (no requests), once per board version.
 */
export function useLikely(data: BoardData, ranking: string[]) {
  const myTeam = data.viewer.captainOf[0];
  const setup = data.captain?.setup;
  const key = ranking.join(",");
  return useMemo(() => {
    const mine = new Map<string, number>();
    const takenAt = new Map<string, number>();
    let next: number | null = null;
    if (!setup || !myTeam || !data.board || !ranking.length) return { mine, takenAt, next };
    const order = buildPickOrder(setup);
    const picks = data.board.grid
      .flat()
      .filter((c) => c.playerId)
      .map((c) => ({ overall: c.overall, round: c.round, teamId: c.teamId, playerId: c.playerId! }));
    for (const p of simulateByRank(setup, order, picks, ranking)) {
      takenAt.set(p.playerId, p.overall);
      if (p.teamId === myTeam && p.dealOf == null) {
        mine.set(p.playerId, p.overall);
        if (next === null || p.overall < next) next = p.overall;
      }
    }
    return { mine, takenAt, next };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ranking's contents and the board's version decide it
  }, [setup, myTeam, data.version, key]);
}
