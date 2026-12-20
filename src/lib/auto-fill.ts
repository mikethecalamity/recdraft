import "server-only";
import { logActivity } from "./activity";
import { defaultTeamNamesById, type loadSeasonData } from "./seasons";

type SeasonData = Awaited<ReturnType<typeof loadSeasonData>>;

/**
 * Activity: picks RecDraft made by itself. `why`: "only valid choice" (the only player that could go there) or
 * "package deal" (a partner placed with the player just drafted)
 */
export async function logAutoPicks(data: SeasonData, picks: { overall: number; teamId: string; playerId: string }[], why: string) {
  const defaults = defaultTeamNamesById(data.teams, (id) => data.players.get(id));
  for (const p of picks) {
    const player = data.players.get(p.playerId);
    await logActivity({
      leagueId: data.season.league_id,
      seasonId: data.season.id,
      kind: "auto_pick",
      actorType: "system",
      actorLabel: "RecDraft",
      detail: {
        player: player ? `${player.first_name} ${player.last_name}` : p.playerId,
        overall: p.overall,
        team: data.teams.find((t) => t.id === p.teamId)?.name ?? defaults.get(p.teamId) ?? null,
        why,
      },
    });
  }
}
