import { NextResponse, type NextRequest } from "next/server";
import { nameColumns, nameSortOf } from "@/lib/name-sort";
import { requireLeagueAdmin } from "@/lib/auth";
import { exampleCsv, playersCsv, type ExportPlayer } from "@/lib/player-import";
import type { CustomField, PlayerWithContact } from "@/lib/types";

/** ?file=example → sample CSV for this league's fields. ?file=export → all players. */
export async function GET(request: NextRequest, { params }: RouteContext<"/[league]/admin/players/csv">) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: fields } = await supabase
    .from("custom_fields")
    .select("*")
    .eq("league_id", league.id)
    .order("sort_order")
    .returns<CustomField[]>();

  let csv: string;
  let name: string;
  if (request.nextUrl.searchParams.get("file") === "export") {
    const { data } = await supabase
      .from("players")
      .select("*, player_contacts(*)")
      .eq("league_id", league.id)
      .order(nameColumns(nameSortOf(league))[0])
      .order(nameColumns(nameSortOf(league))[1])
      .returns<PlayerWithContact[]>();
    const players: ExportPlayer[] = (data ?? []).map((p) => ({
      ...p,
      email: p.player_contacts?.email,
      phone: p.player_contacts?.phone,
    }));
    csv = playersCsv(players, fields ?? []);
    name = `${league.slug}-players.csv`;
  } else {
    csv = exampleCsv(fields ?? []);
    name = `${league.slug}-players-example.csv`;
  }

  // BOM so Excel opens it as UTF-8 (names with accents)
  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
