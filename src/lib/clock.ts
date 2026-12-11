/** Pick timer choices, in seconds. */
export const PICK_SECONDS = [30, 60, 90, 120, 180, 300] as const;

export function pickSecondsLabel(s: number): string {
  return s < 120 ? `${s}s` : `${s / 60} min`;
}

/** "1:22", "0:07" */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Time left on the current pick when an admin changes the timer from `from`
 * to `to` seconds. Longer: the difference is added on (1 min timer at 0:22,
 * changed to 2 min → 1:22). Shorter: anything above the new time drops to it,
 * and anything already under it keeps counting.
 */
export function adjustedRemaining(remainingMs: number, from: number, to: number): number {
  const left = Math.max(0, remainingMs);
  if (to > from) return left + (to - from) * 1000;
  return Math.min(left, to * 1000);
}
