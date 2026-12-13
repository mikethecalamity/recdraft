export type SeasonSummary = { status: string; archived_at: string | null; is_historical: boolean };

/** "No active seasons", "1 active season", "2 active seasons · drafting now" */
export function seasonSummary(seasons: SeasonSummary[]): string {
  const active = seasons.filter((s) => !s.archived_at && !s.is_historical);
  const parts = [active.length ? `${active.length} active season${active.length === 1 ? "" : "s"}` : "No active seasons"];
  if (active.some((s) => s.status === "drafting")) parts.push("drafting now");
  return parts.join(" · ");
}
