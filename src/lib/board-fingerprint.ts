/**
 * A short fingerprint of what a live draft board shows (the picks, the clock, the teams). The server
 * puts it on every board it renders, and boards compare it with /api/board-version to know whether a
 * reload would show anything new. Both sides must build it from the same fields, so it lives here.
 */
export function boardFingerprint(
  season: {
    status: string;
    clock_deadline: string | null;
    clock_paused_ms: number | null;
    pending_deal: unknown;
    archived_at: string | null;
    pick_seconds: number | null;
    picks_paused?: boolean | null;
  } | null,
  picks: { overall: number; player_id: string; current_team_id: string | null }[],
  /** name: the team's own name, or null when it uses the default ("Team Sam") */
  teams: { id: string; name: string | null; captain_player_id: string; draft_slot: number | null }[],
): string {
  const text = JSON.stringify([
    season && [
      season.status,
      season.clock_deadline,
      season.clock_paused_ms,
      season.pending_deal,
      season.archived_at,
      season.pick_seconds,
      !!season.picks_paused,
    ],
    [...picks].sort((a, b) => a.overall - b.overall).map((p) => [p.overall, p.player_id, p.current_team_id]),
    [...teams]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((t) => [t.id, t.name || null, t.captain_player_id, t.draft_slot]),
  ]);
  // FNV-1a: short and quick (only ever compared for equality)
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
