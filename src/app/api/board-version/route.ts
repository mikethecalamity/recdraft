import { boardVersion } from "@/lib/board-version";
import { boardVersionQuery } from "@/lib/board-version-query";

/**
 * GET /api/board-version?season=<id>&at=<change>: the live draft's fingerprint (a plain request, never
 * queued behind other actions). Every screen watching asks with the same `at` (the change that was
 * announced, plus `n` for the follow-up check) or the same 10-second bucket `b`, so the answer is shared
 * from Vercel's cache and the database is asked about once per change, however many people are watching.
 * When the database doesn't answer, nothing is cached (503), so screens just ask again.
 */
export async function GET(request: Request) {
  // Made-up `at`/`b` values would each be a new cache entry and a new database read: refuse them first
  const query = boardVersionQuery(new URL(request.url).searchParams);
  if (!query) return Response.json({ v: null }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const v = await boardVersion(query.season);
  if (v === null) return Response.json({ v: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const cache = query.cache === "at" ? "public, s-maxage=300" : "public, s-maxage=10";
  return Response.json({ v }, { headers: { "Cache-Control": cache } });
}
