import type { Sponsor } from "@/lib/sponsors";
import type { SponsorTile } from "@/lib/sponsor-tile";

/** The tile behind a logo: the same in both themes, so all-white or all-black logos always show. */
export const tileClass = (tile: SponsorTile) =>
  tile === "dark" ? "border-neutral-700 bg-neutral-900" : "border-neutral-200 bg-white dark:border-neutral-300";

/**
 * Sponsor logos at the bottom of a page. Phones: one column, full-width tiles.
 * Wider screens: centered rows that wrap.
 */
export function SponsorStrip({ sponsors }: { sponsors: Sponsor[] }) {
  if (!sponsors.length) return null;
  return (
    <section aria-label="Sponsors" className="space-y-3 pt-4">
      <h2 className="text-center text-xs font-semibold uppercase tracking-wide text-neutral-500">Sponsors</h2>
      <ul className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
        {sponsors.map((s) => {
          const logo = (
            // eslint-disable-next-line @next/next/no-img-element -- storage URL
            <img src={s.logoUrl} alt={s.name} className="h-full w-full object-contain" />
          );
          const box = `flex h-24 w-full items-center justify-center rounded-xl border p-3 sm:h-20 sm:w-48 ${tileClass(s.tile)}`;
          return (
            <li key={s.id}>
              {s.url ? (
                <a href={s.url} target="_blank" rel="noreferrer sponsored" title={s.name} className={`${box} transition hover:shadow-md`}>
                  {logo}
                </a>
              ) : (
                <div title={s.name} className={box}>
                  {logo}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
