// Small pure helpers for the season admin actions (no database), so they can be tested on their own.

/** Month/year selects ("9" + "2026") → "2026-09-01", or null when blank. */
export function monthField(formData: FormData, name: string): { date: string | null } | { error: string } {
  const monthRaw = String(formData.get(`${name}_month`) ?? "").trim();
  const yearRaw = String(formData.get(`${name}_year`) ?? "").trim();
  if (!monthRaw && !yearRaw) return { date: null };
  const month = Number(monthRaw);
  const year = Number(yearRaw);
  if (monthRaw && (!Number.isInteger(month) || month < 1 || month > 12)) return { error: "Month must be 1–12." };
  if (!monthRaw || !Number.isInteger(year) || year < 1990 || year > 2100) return { error: "Pick both a month and a year." };
  return { date: `${year}-${String(month).padStart(2, "0")}-01` };
}

export function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function roundOk(round: number | null, rounds: number): boolean {
  return round === null || (Number.isInteger(round) && round >= 1 && round <= rounds);
}

export const roundLabel = (r: number | null) => (r ? `Round ${r}` : "No round");

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
