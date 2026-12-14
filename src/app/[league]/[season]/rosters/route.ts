import { rosterResponse } from "@/lib/roster-response";

/** Print rosters for this season (see rosterResponse) */
export async function GET(request: Request, { params }: RouteContext<"/[league]/[season]/rosters">) {
  const { league, season } = await params;
  return rosterResponse(request, league, season);
}
