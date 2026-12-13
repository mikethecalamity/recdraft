/**
 * Who did it, on the Activity page: "Jamie Rivera (captain)" or "Jamie Rivera (admin)"
 * when we know the person, else what was logged (a team name, an email).
 */

export interface ActorRow {
  actor_type: string;
  actor_label: string | null;
  season_id: string | null;
  user_id: string | null;
  detail: Record<string, unknown> | null;
}

export interface ActorLookup {
  /** Each season's teams, with the names a captain row might have been logged under */
  teamsBySeason: Map<string, { names: string[]; captainPlayerId: string }[]>;
  /** Player id → "First Last" */
  playerNames: Map<string, string>;
  /** Admin's user id → the player they're linked to in this league */
  adminPlayer: Map<string, string>;
  /** Admin's user id → the first and last name on their login */
  adminNames?: Map<string, string>;
  /** Season id → who its mock draft link was sent to (for older rows that didn't say) */
  mockLinks?: Map<string, { name: string | null; email: string | null; phone: string | null }>;
}

/** The person's name with their role, or null when we don't know who it was. */
export function actorName(row: ActorRow, lookup: ActorLookup): string | null {
  if (row.actor_type === "captain") {
    const logged = row.detail?.actor_player_id;
    const id = typeof logged === "string" ? logged : captainFromLabel(row, lookup);
    const name = id && lookup.playerNames.get(id);
    return name ? `${name} (captain)` : null;
  }
  if (row.actor_type === "admin" && row.user_id) {
    const id = lookup.adminPlayer.get(row.user_id);
    const name = (id && lookup.playerNames.get(id)) || lookup.adminNames?.get(row.user_id);
    return name ? `${name} (admin)` : null;
  }
  if (row.actor_type === "guest") {
    // Older rows: "Mock draft link (Jo Park)", or just "Mock draft link"
    const old = row.actor_label?.match(/^Mock draft link \((.+)\)$/)?.[1];
    if (old) return `${old} (mock draft link)`;
    const link = row.actor_label === "Mock draft link" && row.season_id ? lookup.mockLinks?.get(row.season_id) : undefined;
    if (link) return link.name ? `${link.name} (mock draft link)` : link.email || link.phone || null;
  }
  return null;
}

/** Older rows only have the team name ("Team Jo", or "Team Jo (Jo Park)" for sign-ins). */
function captainFromLabel(row: ActorRow, lookup: ActorLookup): string | null {
  const label = row.actor_label?.trim();
  if (!label || !row.season_id) return null;
  const teams = lookup.teamsBySeason.get(row.season_id) ?? [];
  const match = teams.find((t) => t.names.some((n) => n && (label === n || label.startsWith(`${n} (`))));
  if (match) return match.captainPlayerId;
  // Sign-ins also logged the captain's full name: "Team Nate (Nate Quill)", even when the board says "Team NateQ"
  const full = label.match(/\(([^()]+)\)$/)?.[1]?.trim();
  const byName = full ? teams.filter((t) => lookup.playerNames.get(t.captainPlayerId) === full) : [];
  return byName.length === 1 ? byName[0].captainPlayerId : null;
}

/** "Captain signed in" → "signed in" when the name already says (captain) */
export function kindLabel(label: string, named: boolean): string {
  const lower = label.toLowerCase();
  return named ? lower.replace(/^(captain|admin) /, "") : lower;
}
