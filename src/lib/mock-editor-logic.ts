// The mock draft editor's pure logic (no React), so it can be tested on its own.
import type { EditorPlayer } from "../components/board-editor";
import { spotKey, type Placement } from "./board-edit";
import { shuffleDraftSlotsWithin, type buildPickOrder } from "./draft";
import type { MockPick } from "./mock";
import { firstNameKey, lastNameKey } from "./name-order";
import type { SortData } from "./sort-data";

export interface LockedSpot {
  teamId: string;
  round: number;
  playerId: string;
}

/** Locked players in their team's column; everyone else from the picks, or Undrafted. */
export function placementFor(order: string[], picks: MockPick[], players: Record<string, EditorPlayer>, locked: LockedSpot[]): Placement {
  const placement: Placement = Object.fromEntries(Object.keys(players).map((id) => [id, null]));
  for (const l of locked) placement[l.playerId] = { team: order.indexOf(l.teamId), round: l.round };
  for (const p of picks)
    if (p.playerId in placement && order.includes(p.teamId)) placement[p.playerId] = { team: order.indexOf(p.teamId), round: p.round };
  return placement;
}

export function picksFrom(order: string[], placement: Placement, locked: LockedSpot[]): MockPick[] {
  const lockedIds = new Set(locked.map((l) => l.playerId));
  return Object.entries(placement)
    .filter(([id, spot]) => spot && !lockedIds.has(id))
    .map(([id, spot]) => ({ teamId: order[spot!.team], round: spot!.round, playerId: id }));
}

/** The spots (as `spotKey`s) that have someone in them */
export function filledSpots(placement: Placement): Set<string> {
  return new Set(
    Object.values(placement)
      .filter(Boolean)
      .map((s) => spotKey(s!)),
  );
}

/** Every spot on the board has someone */
export function isFull(placement: Placement, spots: number): boolean {
  return filledSpots(placement).size >= spots;
}

/** The placed picks, each with its overall pick number from the draft's pick order (0 if the slot isn't found) */
export function picksWithOverall(slots: ReturnType<typeof buildPickOrder>, order: string[], placement: Placement, locked: LockedSpot[]) {
  return picksFrom(order, placement, locked).map((p) => ({
    ...p,
    overall: slots.find((s) => s.teamId === p.teamId && s.round === p.round)?.overall ?? 0,
  }));
}

/** The Undrafted list in the chosen order (like the board's Players tab); unknowns last */
export function sortPlayers(ids: string[], players: Record<string, EditorPlayer>, sort: string, data?: SortData): string[] {
  const name = (id: string) => players[id].sortKey ?? players[id].name;
  const field = sort.startsWith("field:") ? data?.fields.find((f) => f.id === sort.slice(6)) : undefined;
  const num = (v: number | undefined) => v ?? Infinity;
  return [...ids].sort((a, b) => {
    let d = 0;
    // No position goes last
    if (sort === "position")
      d =
        !players[a].note || !players[b].note
          ? Number(!players[a].note) - Number(!players[b].note)
          : players[a].note!.localeCompare(players[b].note!);
    else if (sort === "first") d = firstNameKey(players[a].name).localeCompare(firstNameKey(players[b].name));
    else if (sort === "last") d = lastNameKey(players[a].name).localeCompare(lastNameKey(players[b].name));
    else if (sort === "avg") d = num(data?.avg[a]) - num(data?.avg[b]);
    else if (sort === "xrank") d = num(data?.xrank[a]) - num(data?.xrank[b]);
    else if (field) {
      const x = data?.values[a]?.[field.id] ?? "";
      const y = data?.values[b]?.[field.id] ?? "";
      if (!x || !y) d = Number(!x) - Number(!y);
      else d = field.type === "number" ? (Number(y) || 0) - (Number(x) || 0) : x.localeCompare(y, undefined, { numeric: true });
    }
    return (Number.isNaN(d) ? 0 : d) || name(a).localeCompare(name(b));
  });
}

/** The value under each undrafted name for the chosen sort */
export function sortNote(id: string, sort: string, data?: SortData): string | undefined {
  if (!data) return undefined;
  if (sort === "avg") return data.avg[id] !== undefined ? `avg #${data.avg[id]}` : "??";
  if (sort === "xrank") return data.xrank[id] ? `xRank #${data.xrank[id]}` : "??";
  if (sort.startsWith("field:")) {
    const f = data.fields.find((x) => x.id === sort.slice(6));
    return f ? `${f.name}: ${data.values[id]?.[f.id] || "??"}` : undefined;
  }
  return undefined;
}

/** A random order that keeps every captain inside their pick limit (plain shuffle if the limits can't all fit) */
export function randomOrder(teams: { id: string; min?: number | null; max?: number | null }[]): string[] {
  const ids = teams.map((t) => t.id);
  const slots = shuffleDraftSlotsWithin(ids, Object.fromEntries(teams.map((t) => [t.id, { min: t.min, max: t.max }])));
  return slots ? [...ids].sort((a, b) => slots[a] - slots[b]) : shuffled(ids);
}

export function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
