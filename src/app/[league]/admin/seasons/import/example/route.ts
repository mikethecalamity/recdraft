import { NextResponse } from "next/server";
import { requireLeagueAdmin } from "@/lib/auth";
import { exampleSeasonCsv } from "@/lib/season-import";

/** A sample past-season draft to fill in, using this league's position names. */
export async function GET(_request: Request, { params }: RouteContext<"/[league]/admin/seasons/import/example">) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: positions } = await supabase
    .from("positions")
    .select("name")
    .eq("league_id", league.id)
    .order("sort_order")
    .returns<{ name: string }[]>();
  const names = league.positions_enabled ? (positions ?? []).map((p) => p.name) : [];
  return new NextResponse(`﻿${exampleSeasonCsv(names)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${league.slug}-past-season-example.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
