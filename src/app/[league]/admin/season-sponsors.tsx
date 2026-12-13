"use client";

import { useState, useTransition } from "react";
import type { Sponsor } from "@/lib/sponsors";
import type { SponsorsMode } from "@/lib/types";
import { setSeasonSponsorsMode } from "./sponsor-actions";
import { SponsorsEditor } from "./sponsors-editor";

const OPTIONS: { value: SponsorsMode; label: string; hint: (leagueCount: number) => string }[] = [
  { value: "none", label: "No sponsors", hint: () => "This season's pages show none" },
  {
    value: "league",
    label: "Use league sponsors",
    hint: (n) => `The league's ${n} sponsor${n === 1 ? "" : "s"}, set in League settings`,
  },
  {
    value: "add",
    label: "Add to league sponsors",
    hint: (n) => `The league's ${n}, then the ones you add here`,
  },
  {
    value: "own",
    label: "Replace league sponsors",
    hint: () => "Only the ones you add here",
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

  return (
    <div className="space-y-3">
      <fieldset disabled={readOnly || pending}>
        <legend className="sr-only">Season sponsors</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {OPTIONS.map((o) => {
            const on = mode === o.value;
            return (
              <label
                key={o.value}
                className={`cursor-pointer rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500 has-[:disabled]:cursor-not-allowed ${
                  on
                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-neutral-300 hover:border-emerald-500 hover:bg-emerald-50/60 dark:border-neutral-700 dark:hover:bg-emerald-950/30"
                }`}
              >
                <input
                  type="radio"
                  name="sponsors_mode"
                  value={o.value}
                  checked={on}
                  onChange={() => choose(o.value)}
                  className="sr-only"
                />
                <span className="flex items-center justify-between gap-2 font-semibold">
                  {o.label}
                  {on && (
                    <svg
                      viewBox="0 0 20 20"
                      className="h-5 w-5 shrink-0 text-emerald-600"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      aria-hidden
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4 10 4 4 8-8" />
                    </svg>
                  )}
                </span>
                <span className="mt-0.5 block text-sm text-neutral-500">{o.hint(leagueCount)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {(mode === "add" || mode === "own") && !readOnly && (
        <SponsorsEditor key={initial.map((s) => s.id).join()} slug={slug} seasonSlug={seasonSlug} initial={initial} />
      )}
    </div>
  );
}
