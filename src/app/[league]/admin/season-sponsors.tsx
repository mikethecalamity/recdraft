"use client";

import { useState, useTransition } from "react";
import type { Sponsor } from "@/lib/sponsors";
import type { SponsorsMode } from "@/lib/types";
import { setSeasonSponsorsMode } from "./sponsor-actions";
import { SponsorsEditor } from "./sponsors-editor";

const OPTIONS: { value: SponsorsMode; label: string; hint: (leagueCount: number) => string }[] = [
  { value: "none", label: "No sponsors", hint: () => "This season's pages show no sponsors." },
  {
    value: "league",
    label: "Use league sponsors",
    hint: (n) => `Shows the league's ${n} sponsor${n === 1 ? "" : "s"}, set in League settings.`,
  },
  {
    value: "add",
    label: "Add to league sponsors",
    hint: (n) => `Shows the league's ${n} sponsor${n === 1 ? "" : "s"}, then the ones you add here.`,
  },
  {
    value: "own",
    label: "Replace league sponsors",
    hint: () => "Shows only the sponsors you add here, not the league's.",
  },
];

/** A season shows no sponsors, the league's, the league's plus its own, or only its own. */
export function SeasonSponsors({
  slug,
  seasonSlug,
  mode: saved,
  leagueCount,
  initial,
  readOnly,
}: {
  slug: string;
  seasonSlug: string;
  mode: SponsorsMode;
  leagueCount: number;
  initial: Sponsor[];
  readOnly: boolean;
}) {
  const [mode, setMode] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const choose = (next: SponsorsMode) => {
    setMode(next);
    start(async () => {
      setError(null);
      const result = await setSeasonSponsorsMode(slug, seasonSlug, next);
      if (result.error) {
        setError(result.error);
        setMode(saved);
      }
    });
  };
  const picked = OPTIONS.find((o) => o.value === mode)!;

  return (
    <div className="space-y-3">
      <fieldset disabled={readOnly || pending} className="space-y-1.5">
        <legend className="sr-only">Season sponsors</legend>
        <div className="inline-flex flex-wrap rounded-2xl border border-neutral-300 p-0.5 dark:border-neutral-700">
          {OPTIONS.map((o) => (
            <label
              key={o.value}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500 has-[:disabled]:cursor-not-allowed ${
                mode === o.value
                  ? "bg-emerald-600 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              }`}
            >
              <input
                type="radio"
                name="sponsors_mode"
                value={o.value}
                checked={mode === o.value}
                onChange={() => choose(o.value)}
                className="sr-only"
              />
              {o.label}
            </label>
          ))}
        </div>
        <p className="text-xs text-neutral-500">{picked.hint(leagueCount)}</p>
      </fieldset>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {(mode === "add" || mode === "own") && !readOnly && (
        <SponsorsEditor key={initial.map((s) => s.id).join()} slug={slug} seasonSlug={seasonSlug} initial={initial} />
      )}
    </div>
  );
}
