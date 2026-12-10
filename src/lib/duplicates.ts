import "server-only";
import type { requireLeagueAdmin } from "./auth";
import { findDuplicatePairs, type DuplicatePair, type NamedPlayer } from "./name-match";

type Db = Awaited<ReturnType<typeof requireLeagueAdmin>>["supabase"];

/** Possible duplicate players for Merge & fix, minus pairs marked "Not the same". */
export async function possibleDuplicates<P extends NamedPlayer & { id: string }>(
  supabase: Db,
  leagueId: string,
  players: P[],
): Promise<DuplicatePair<P>[]> {
  const { data: dismissed } = await supabase
    .from("player_merge_dismissals")
    .select("player_a, player_b")
    .eq("league_id", leagueId)
    .returns<{ player_a: string; player_b: string }[]>();
  const notSame = new Set((dismissed ?? []).map((d) => `${d.player_a}:${d.player_b}`));
  return findDuplicatePairs(players).filter(({ a, b }) => !notSame.has([a.id, b.id].sort().join(":")));
}
