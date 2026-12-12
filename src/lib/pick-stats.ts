/**
 * A player's draft summary for their card and profile: average, most recent,
 * highest and lowest pick. Every pick counts, including seasons as a captain
 * or in a package deal (those are marked ★ / 🔗 where shown).
 */
export interface PickEntry {
  season: string;
  round: number | null;
  overall: number | null;
  wasCaptain: boolean;
  /** In a package deal that season */
  hasPartner: boolean;
}

export interface Pick {
  season: string;
  round: number;
  overall: number;
  /** ★ captain (wins over 🔗 when both), 🔗 package deal */
  marker: "captain" | "deal" | null;
}

export interface PickStats {
  count: number;
  /** Recency-weighted average round (rounded) and overall pick (one decimal): each older draft counts RECENCY times the one after it */
  average: { round: number; overall: number };
  mostRecent: Pick;
  highest: Pick;
  lowest: Pick;
}

export const RECENCY = 0.75;

/** entries: most recent first */
export function pickStats(entries: PickEntry[]): PickStats | null {
  const picks: Pick[] = entries
    .filter((e) => e.round && e.overall)
    .map((e) => ({
      season: e.season,
      round: e.round!,
      overall: e.overall!,
      marker: e.wasCaptain ? "captain" : e.hasPartner ? "deal" : null,
    }));
  if (!picks.length) return null;
  // Most recent draft counts fully, the one before 0.75, then 0.56, …
  const w = picks.map((_, i) => RECENCY ** i);
  const total = w.reduce((a, b) => a + b, 0);
  const avg = (xs: number[]) => xs.reduce((a, x, i) => a + x * w[i], 0) / total;
  // Ties go to the most recent season (first in the list)
  const highest = picks.reduce((best, p) => (p.overall < best.overall ? p : best));
  const lowest = picks.reduce((worst, p) => (p.overall > worst.overall ? p : worst));
  return {
    count: picks.length,
    average: { round: Math.round(avg(picks.map((p) => p.round))), overall: Math.round(avg(picks.map((p) => p.overall)) * 10) / 10 },
    mostRecent: picks[0],
    highest,
    lowest,
  };
}

export const formatPick = (p: { round: number; overall: number }) => `R${p.round} (#${p.overall})`;
