import { NextResponse } from "next/server";
import { requireLeagueAdmin } from "@/lib/auth";
import { seasonCsv, type ExportPick } from "@/lib/season-import";
import { loadSeason, loadSeasonData, playerName } from "@/lib/seasons";

/** The season's draft as CSV, in the same format the past-season import reads. */
export async function GET(_request: Request, { params }: RouteContext<"/[league]/admin/seasons/[season]/export">) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const data = await loadSeasonData(supabase, season);

  const { data: links } = await supabase
    .from("season_links")
    .select("player_id, partner_id")
    .eq("season_id", season.id)
    .returns<{ player_id: string; partner_id: string }[]>();

  const display = new Map(data.roster.map((r) => [r.player_id, r.display_name || playerName(data.players.get(r.player_id))]));
  const name = (id: string) => display.get(id) ?? playerName(data.players.get(id));
  const positionOf = new Map(data.roster.map((r) => [r.player_id, r.position_id]));
  const positionName = new Map(data.positions.map((p) => [p.id, p.name]));

  // Partners: imported links, plus this season's captain ↔ package deal pairs
  const partners = new Map<string, Set<string>>();
  const add = (a: string, b: string) => partners.set(a, (partners.get(a) ?? new Set()).add(b));
  for (const l of links ?? []) add(l.player_id, l.partner_id);
  for (const d of data.deals) {
    const captain = data.teams.find((t) => t.id === d.team_id)?.captain_player_id;
    if (!captain) continue;
    add(d.player_id, captain);
    add(captain, d.player_id);
  }
  const captains = new Set(data.teams.map((t) => t.captain_player_id));
  const teamName = new Map(data.teams.map((t) => [t.id, t.name]));

  const picks: ExportPick[] = data.picks.map((p) => {
    const pos = positionOf.get(p.player_id);
    const mates = [...(partners.get(p.player_id) ?? [])];
    return {
      pick: p.overall,
      team: teamName.get(p.team_id) ?? "",
      player: name(p.player_id),
      position: (pos && positionName.get(pos)) || "",
      captain: captains.has(p.player_id),
      // More than one partner: "A; B" (the import reads it back the same way)
      partner: mates.map(name).sort().join("; "),
    };
  });

  return new NextResponse(`﻿${seasonCsv(picks)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${league.slug}-${season.slug}-draft.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
