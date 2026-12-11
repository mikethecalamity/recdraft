import "server-only";
import { buildPickOrder, currentSlot, forcedPicks } from "./draft";
import type { loadSeasonData } from "./seasons";
import type { createAdminClient } from "./supabase/server";

type Db = ReturnType<typeof createAdminClient>;
type SeasonData = Awaited<ReturnType<typeof loadSeasonData>>;

/**
 * Makes the picks that have only one possible outcome (see forcedPicks), after a pick
 * or when the draft starts. `trigger` is the pick that led to them: undoing it takes
 * them back too. `picks` are the picks already made (including the trigger).
 * Returns how many were filled in and whether the draft is now complete.
 */
export async function fillForcedPicks(
  db: Db,
  data: SeasonData,
  picks: { overall: number; round: number; teamId: string; playerId: string }[],
  trigger: number | null,
): Promise<{ filled: number; complete: boolean }> {
  const order = buildPickOrder(data.setup);
  const forced = forcedPicks(data.setup, order, picks);
  if (forced.length) {
    const { error } = await db.from("picks").insert(
      forced.map((p) => ({
        season_id: data.season.id,
        team_id: p.teamId,
        current_team_id: p.teamId,
        round: p.round,
        overall: p.overall,
        player_id: p.playerId,
        deal_of: trigger,
      })),
    );
    if (error) return { filled: 0, complete: !currentSlot(order, picks) };
    await db
      .from("priority_lists")
      .delete()
      .in(
        "player_id",
        forced.map((p) => p.playerId),
      )
      .in(
        "team_id",
        data.teams.map((t) => t.id),
      );
  }
  return { filled: forced.length, complete: !currentSlot(order, [...picks, ...forced]) };
}
