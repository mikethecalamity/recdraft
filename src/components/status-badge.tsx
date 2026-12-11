import type { Season } from "@/lib/types";

const STYLES: Record<Season["status"], [string, string]> = {
  setup: ["Pre-draft", "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"],
  drafting: ["Drafting", "animate-pulse bg-red-600 text-white"],
  complete: ["Draft done", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  locked: ["Locked", "bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200"],
};

/** Pre-draft · Drafting · Draft done · Locked (or Imported for past-season imports). */
export function StatusBadge({ season }: { season: Pick<Season, "status" | "is_historical"> & { is_private?: boolean } }) {
  const [label, cls] = season.is_historical ? ["Imported", STYLES.locked[1]] : STYLES[season.status];
  const badge = <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
  if (!season.is_private) return badge;
  // Only admins ever see private seasons
  return (
    <>
      {badge}
      <span
        className="shrink-0 rounded-full border border-amber-400 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:border-amber-600 dark:text-amber-400"
        title="Only league admins can see this season"
      >
        Private
      </span>
    </>
  );
}
