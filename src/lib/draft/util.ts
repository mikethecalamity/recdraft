/** "Mike Smith" → "mike-smith". Accents removed, anything else non-alphanumeric dropped. */
export function slugify(...parts: string[]): string {
  return parts
    .join(" ")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Adds -2, -3… until the slug isn't taken. Player slugs are made once and never change. */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = base || "player";
  if (!used.has(root)) return root;
  let n = 2;
  while (used.has(`${root}-${n}`)) n++;
  return `${root}-${n}`;
}

/** Default team name: "Team <First Name>". */
export function defaultTeamName(captainFirstName: string): string {
  return `Team ${captainFirstName.trim()}`;
}

/**
 * Default team names for a season's captains, in the same order: "Team Nate", or when
 * two captains share a first name, their last initial too ("Team NateM", "Team NateG"),
 * or the whole last name if that's shared as well. Matches default_team_name() in SQL.
 */
export function defaultTeamNames(captains: { first: string; last: string }[]): string[] {
  const norm = (s: string) => s.trim().toLowerCase();
  return captains.map((c, i) => {
    const first = c.first.trim();
    const last = c.last.trim();
    const twins = captains.filter((o, j) => j !== i && norm(o.first) === norm(first));
    if (!twins.length || !last) return `Team ${first}`;
    const initial = last[0].toUpperCase();
    const sameInitial = twins.some((o) => norm(o.last).charAt(0) === initial.toLowerCase());
    return `Team ${first}${sameInitial ? last.replace(/\s+/g, "") : initial}`;
  });
}

/**
 * Link that opens the phone's messaging app with every number filled in.
 * iOS needs the /open?addresses= form for group messages; Android takes a list.
 */
export function smsGroupLink(phones: (string | null | undefined)[], platform: "ios" | "other"): string | null {
  const numbers = phones
    .map((p) => (p ?? "").replace(/[^\d+]/g, ""))
    .filter((p) => p.replace(/\D/g, "").length >= 7);
  if (numbers.length === 0) return null;
  return platform === "ios" ? `sms://open?addresses=${numbers.join(",")}` : `sms:${numbers.join(",")}`;
}
