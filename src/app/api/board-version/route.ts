import { boardVersion } from "@/lib/board-version";

/** GET /api/board-version?season=<id>: the live draft's fingerprint (a plain request, never queued behind other actions) */
export async function GET(request: Request) {
  const season = new URL(request.url).searchParams.get("season") ?? "";
  return Response.json({ v: await boardVersion(season) }, { headers: { "Cache-Control": "no-store" } });
}
