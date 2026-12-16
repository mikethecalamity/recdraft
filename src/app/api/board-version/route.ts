import { boardVersion } from "@/lib/board-version";

/**
 * GET /api/board-version?season=<id>&at=<change>: the live draft's fingerprint (a plain request, never
 * queued behind other actions). Every screen watching asks with the same `at` (the change that was
 * announced) or the same 10-second bucket `b`, so the answer is shared from Vercel's cache and the
 * database is asked about once per change, however many people are watching.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const season = params.get("season") ?? "";
  const cache = params.has("at") ? "public, s-maxage=300" : params.has("b") ? "public, s-maxage=10" : "no-store";
  return Response.json({ v: await boardVersion(season) }, { headers: { "Cache-Control": cache } });
}
