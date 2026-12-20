// One spelling per value (lowercase, no leading zeros): every other spelling would be a cache entry of its own
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WHOLE = /^(0|[1-9]\d{0,15})$/;
/** How old `at` (the change's time, epoch ms, from the database's clock) may be: late timers */
const AT_WINDOW_MS = 15 * 60_000;
/** How far ahead of this server's clock `at` may be: clock skew only (it's a time that has already happened) */
const AT_AHEAD_MS = 60_000;
/** How many 10-second buckets `b` may be from now's (5 minutes: a device clock a few minutes off still works) */
const B_WINDOW = 30;

/**
 * The version check's query, or null when it isn't one a screen sends: `season` a UUID, and exactly one of `at`
 * (a time near now, optionally with n=2) or `b` (a 10-second bucket near now's). Anything else would only make
 * a new cache entry, and so a new database read each.
 */
export function boardVersionQuery(params: URLSearchParams, now = Date.now()): { season: string; cache: "at" | "b"; at?: number } | null {
  // Any other parameter would be a new cache entry (and database read) of its own
  for (const k of params.keys()) if (!["season", "at", "b", "n"].includes(k)) return null;
  const season = params.get("season") ?? "";
  if (!UUID.test(season)) return null;
  const at = params.get("at");
  const b = params.get("b");
  const n = params.get("n");
  if ((at === null) === (b === null)) return null;
  if (params.getAll("season").length > 1 || params.getAll("at").length > 1 || params.getAll("b").length > 1) return null;
  if (at !== null) {
    if (!WHOLE.test(at) || Number(at) < now - AT_WINDOW_MS || Number(at) > now + AT_AHEAD_MS) return null;
    if (n !== null && n !== "2") return null;
    return { season, cache: "at", at: Number(at) };
  }
  if (n !== null || !WHOLE.test(b!) || Math.abs(Number(b) - Math.floor(now / 10_000)) > B_WINDOW) return null;
  return { season, cache: "b" };
}
