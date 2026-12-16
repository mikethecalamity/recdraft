import { boardVersion } from "@/lib/board-version";

/**
 * GET /api/board-version?season=<id>&at=<change>: the live draft's fingerprint (a plain request, never
 * queued behind other actions). Every screen watching asks with the same `at` (the change that was
 * announced, plus `n` for the follow-up check) or the same 10-second bucket `b`, so the answer is shared
 * from Vercel's cache and the database is asked about once per change, however many people are watching.
 * When the database doesn't answer, nothing is cached (503), so screens just ask again.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const v = await boardVersion(params.get("season") ?? "");
  if (v === null) return Response.json({ v: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const cache = params.has("at") ? "public, s-maxage=300" : params.has("b") ? "public, s-maxage=10" : "no-store";
  return Response.json({ v }, { headers: { "Cache-Control": cache } });
}
