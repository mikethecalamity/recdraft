import { latestLockedSeason } from "@/lib/latest-season";
import { rosterResponse } from "@/lib/roster-response";

/** The league's latest locked season's rosters: an embed pasted once keeps showing the newest ones */
export async function GET(request: Request, { params }: RouteContext<"/[league]/rosters/latest">) {
  const { league } = await params;
  const latest = await latestLockedSeason(league);
  if (!latest) return new Response("No locked public season yet.", { status: 404 });
  return rosterResponse(request, latest.league, latest.season);
}
