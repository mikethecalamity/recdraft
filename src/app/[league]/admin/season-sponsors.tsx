"use client";

import { useState, useTransition } from "react";
import type { Sponsor } from "@/lib/sponsors";
import { setSeasonOwnSponsors } from "./sponsor-actions";
import { SponsorsEditor } from "./sponsors-editor";

/** A season shows the league's sponsors, or its own list (which starts as a copy of the league's). */
export function SeasonSponsors({
  slug,
  seasonSlug,
  own,
  leagueCount,
  initial,
  readOnly,
}: {
  slug: string;
  seasonSlug: string;
  own: boolean;
  leagueCount: number;
  initial: Sponsor[];
  readOnly: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const choose = (next: boolean) =>
    start(async () => {
      setError(null);
      const result = await setSeasonOwnSponsors(slug, seasonSlug, next);
      if (result.error) setError(result.error);
    });

  return (
    <div className="space-y-3">
      <fieldset disabled={readOnly || pending} className="space-y-1.5 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="own_sponsors" checked={!own} onChange={() => choose(false)} className="accent-emerald-600" />
          Use the league&apos;s sponsors ({leagueCount}, set in League settings)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="own_sponsors" checked={own} onChange={() => choose(true)} className="accent-emerald-600" />
          This season has its own sponsors
        </label>
      </fieldset>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {own && !readOnly && <SponsorsEditor key={initial.map((s) => s.id).join()} slug={slug} seasonSlug={seasonSlug} initial={initial} />}
    </div>
  );
}
