/**
 * xRank: where a player is expected to go in this draft, as a rank among this season's draftable
 * players (1 = first). Blends three sources, each turned into "how far into the draft" (0–1) so
 * drafts of different sizes compare:
 *  - past drafts (pick ÷ players drafted that season), recent seasons counting more
 *  - the official mock draft
 *  - people's own mock drafts (the middle value, captains counting more than others), once at least MIN_CAPTAIN_MOCKS exist
 * Players with none of these have no xRank ("??", listed last).
 */
import { RECENCY } from "./pick-stats";

export const MIN_CAPTAIN_MOCKS = 3;
/** How much each source counts (only the ones a player has are used) */
export const WEIGHTS = { history: 0.5, official: 0.25, captains: 0.25, locked: 0.5 };
/** An invited person's own mock counts this much next to a captain's or an admin's */
export const OTHER_MOCK_WEIGHT = 0.5;
/** A past season as a captain or in a package deal (round set ahead): counts this much, by its round only */
export const LOCKED_SEASON_WEIGHT = 0.5;

export interface XRankInput {
  /** Players to rank (this season's players) */
  players: { id: string; sortKey: string }[];
  /** Captains and package deals already placed in a round this season: that round's spot (0–1), blended with their past picks */
  fixed?: Map<string, number>;
  /** Each player's past picks, most recent first: overall pick and how many were drafted that season */
  history: Map<string, { overall: number; drafted: number; round?: number; rounds?: number; locked?: boolean }[]>;
  /** Official mock: player → overall spot; size = picks in the mock board */
  official: { spots: Map<string, number>; size: number } | null;
  /** Own mocks (copies nobody changed already left out); weight 1 for captains and admins, OTHER_MOCK_WEIGHT for invited people */
  captains: { spots: Map<string, number>; size: number; weight?: number }[];
}

/** The middle value, where each value counts by its weight */
export function weightedMedian(xs: { v: number; w: number }[]): number {
  const s = [...xs].sort((a, b) => a.v - b.v);
  const half = s.reduce((a, x) => a + x.w, 0) / 2;
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    run += s[i].w;
    if (run > half) return s[i].v;
    if (run === half) return (s[i].v + s[i + 1].v) / 2;
  }
  return s[s.length - 1].v;
}

/** Each player's blended 0–1 score (lower = drafted earlier), or undefined with no data */
export function xScores(input: XRankInput): Map<string, number> {
  const out = new Map<string, number>();
  const useCaptains = input.captains.length >= MIN_CAPTAIN_MOCKS;
  for (const { id } of input.players) {
    const parts: { w: number; v: number }[] = [];
    const fixed = input.fixed?.get(id);
    if (fixed !== undefined) parts.push({ w: WEIGHTS.locked, v: fixed });
    const past = (input.history.get(id) ?? []).filter((h) => h.overall > 0 && h.drafted > 0);
    if (past.length) {
      // Seasons as a captain or in a package deal: the round was set ahead, so use the middle of it, and count it less
      const spot = (h: (typeof past)[number]) =>
        h.locked && h.round && h.rounds ? Math.min(1, (h.round - 0.5) / h.rounds) : Math.min(1, h.overall / h.drafted);
      const w = past.map((h, i) => RECENCY ** i * (h.locked ? LOCKED_SEASON_WEIGHT : 1));
      const v = past.reduce((a, h, i) => a + spot(h) * w[i], 0) / w.reduce((a, b) => a + b, 0);
      parts.push({ w: WEIGHTS.history, v });
    }
    const o = input.official?.spots.get(id);
    if (o && input.official!.size) parts.push({ w: WEIGHTS.official, v: Math.min(1, o / input.official!.size) });
    if (useCaptains) {
      const vs = input.captains
        .filter((c) => c.spots.has(id) && c.size)
        .map((c) => ({ v: Math.min(1, c.spots.get(id)! / c.size), w: c.weight ?? 1 }));
      if (vs.length) parts.push({ w: WEIGHTS.captains, v: weightedMedian(vs) });
    }
    if (parts.length) out.set(id, parts.reduce((a, p) => a + p.w * p.v, 0) / parts.reduce((a, p) => a + p.w, 0));
  }
  return out;
}

/** Player → xRank (1 = expected first); players without data are left out */
export function xRanks(input: XRankInput): Map<string, number> {
  const scores = xScores(input);
  const key = new Map(input.players.map((p) => [p.id, p.sortKey]));
  return new Map(
    [...scores].sort((a, b) => a[1] - b[1] || (key.get(a[0]) ?? "").localeCompare(key.get(b[0]) ?? "")).map(([id], i) => [id, i + 1]),
  );
}
