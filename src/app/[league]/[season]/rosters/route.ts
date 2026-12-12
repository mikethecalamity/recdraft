import { loadBoard } from "@/lib/board-data";
import { rosterImage } from "@/lib/roster-image";
import { buildRosterSheet } from "@/lib/roster-sheet";

/**
 * Download rosters: the season's teams as an image (captain on top, players by
 * position, alphabetical, no picks or rounds). Anyone who can see the board can
 * download it, once every pick is in.
 */
export async function GET(_request: Request, { params }: RouteContext<"/[league]/[season]/rosters">) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const data = await loadBoard(leagueSlug, seasonSlug);
  if (data.season.status !== "complete" && data.season.status !== "locked") {
    return new Response("Rosters are ready once every pick is in.", { status: 404 });
  }
  const members: Record<string, string[]> = {};
  for (const [playerId, teamId] of Object.entries(data.currentTeam)) (members[teamId] ??= []).push(playerId);
  const teams = buildRosterSheet({
    teams: data.teams.map((t) => ({ id: t.id, name: t.name, captainId: t.captainId, draftSlot: t.slot })),
    members,
    name: (id) => data.players[id]?.name ?? "Unknown player",
    sortKey: (id) => data.players[id]?.sortKey ?? "",
    positionOf: (id) => data.players[id]?.positionId ?? null,
    positions: data.positions,
    captainOnTeam: true,
  });
  const image = await rosterImage(`${data.league.name} – ${data.season.name}`, "Made with RecDraft · recdraft.app", teams);
  const png = await image.arrayBuffer();
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${data.league.slug}-${data.season.slug}-rosters.png"`,
      "Cache-Control": "no-store",
    },
  });
}
