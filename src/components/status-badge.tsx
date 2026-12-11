import type { Season } from "@/lib/types";

const STYLES: Record<Season["status"], [string, string]> = {
  setup: ["Pre-draft", "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"],
  drafting: ["Drafting", "animate-pulse bg-red-600 text-white"],
  complete: ["Draft done", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  locked: ["Locked", "bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200"],
};

/** Pre-draft · Drafting · Draft done · Locked (or Imported for past-season imports). */
export function StatusBadge({ season }: { season: Pick<Season, "status" | "is_historical"> }) {
  const [label, cls] = season.is_historical ? ["Imported", STYLES.locked[1]] : STYLES[season.status];
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}
