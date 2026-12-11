import type { CSSProperties } from "react";
import type { Sponsor } from "@/lib/sponsors";
import type { SponsorTile } from "@/lib/sponsor-tile";

/** The tile behind a logo: the same in both themes, so all-white or all-black logos always show. */
export const tileClass = (tile: SponsorTile) =>
  tile === "dark" ? "border-neutral-700 bg-neutral-900" : "border-neutral-200 bg-white dark:border-neutral-300";

/**
 * Sponsor logos at the bottom of a page. Phones: one column, full-width tiles.
 * Wider screens: centered rows sized to fit the page, wrapping as more are added.
 */
export function SponsorStrip({ sponsors }: { sponsors: Sponsor[] }) {
  if (!sponsors.length) return null;
  // Wider screens: every tile the same width, sharing the row (up to 28rem each); once they'd be narrower
  // than 12rem they stay 12rem and wrap, with the last row centered
  const n = sponsors.length;
  const tileWidth = `clamp(12rem, calc((100% - ${(n - 1) * 0.75}rem) / ${n}), 28rem)`;
  return (
    <section aria-label="Sponsors" className="space-y-3 pt-4">
      <h2 className="text-center text-xs font-semibold uppercase tracking-wide text-neutral-500">Sponsors</h2>
      <ul className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
        {sponsors.map((s) => {
          const logo = (
            // eslint-disable-next-line @next/next/no-img-element -- storage URL
            <img src={s.logoUrl} alt={s.name} className="h-full w-full object-contain" />
          );
          // Phones: full width. Wider screens: see tileWidth
          const box = `flex h-24 w-full items-center justify-center rounded-xl border p-3 sm:aspect-[5/2] sm:h-auto ${tileClass(s.tile)}`;
          return (
            <li key={s.id} className="sm:w-(--tile)" style={{ "--tile": tileWidth } as CSSProperties}>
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
