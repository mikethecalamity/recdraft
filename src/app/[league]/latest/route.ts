import { latestLockedSeason } from "@/lib/latest-season";

/** The league's latest locked season's board (where a latest-rosters embed links to) */
export async function GET(request: Request, { params }: RouteContext<"/[league]/latest">) {
  const { league } = await params;
  const latest = await latestLockedSeason(league);
  return Response.redirect(new URL(latest ? `/${latest.league}/${latest.season}` : `/${league}`, request.url), 307);
}
