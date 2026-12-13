/**
 * xRank: where a player is expected to go in this draft, as a rank among this season's draftable
 * players (1 = first). Blends three sources, each turned into "how far into the draft" (0–1) so
 * drafts of different sizes compare:
 *  - past drafts (pick ÷ players drafted that season), recent seasons counting more
 *  - the official mock draft
 *  - captains' own mock drafts (the middle value), once at least MIN_CAPTAIN_MOCKS made one
 * Players with none of these have no xRank ("??", listed last).
 */
import { RECENCY } from "./pick-stats";

export const MIN_CAPTAIN_MOCKS = 3;
/** How much each source counts (only the ones a player has are used) */
export const WEIGHTS = { history: 0.5, official: 0.25, captains: 0.25 };

export interface XRankInput {
  /** Players to rank (this season's pool, without captains and package deals already placed) */
  players: { id: string; sortKey: string }[];
  /** Each player's past picks, most recent first: overall pick and how many were drafted that season */
  history: Map<string, { overall: number; drafted: number }[]>;
  /** Official mock: player → overall spot; size = picks in the mock board */
  official: { spots: Map<string, number>; size: number } | null;
  /** Captains' own mocks (copies nobody changed already left out) */
  captains: { spots: Map<string, number>; size: number }[];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Each player's blended 0–1 score (lower = drafted earlier), or undefined with no data */
export function xScores(input: XRankInput): Map<string, number> {
  const out = new Map<string, number>();
  const useCaptains = input.captains.length >= MIN_CAPTAIN_MOCKS;
  for (const { id } of input.players) {
    const parts: { w: number; v: number }[] = [];
    const past = (input.history.get(id) ?? []).filter((h) => h.overall > 0 && h.drafted > 0);
    if (past.length) {
      const w = past.map((_, i) => RECENCY ** i);
      const v = past.reduce((a, h, i) => a + Math.min(1, h.overall / h.drafted) * w[i], 0) / w.reduce((a, b) => a + b, 0);
      parts.push({ w: WEIGHTS.history, v });
    }
    const o = input.official?.spots.get(id);
    if (o && input.official!.size) parts.push({ w: WEIGHTS.official, v: Math.min(1, o / input.official!.size) });
    if (useCaptains) {
      const vs = input.captains.filter((c) => c.spots.has(id) && c.size).map((c) => Math.min(1, c.spots.get(id)! / c.size));
      if (vs.length) parts.push({ w: WEIGHTS.captains, v: median(vs) });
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
