"use client";

import { useState, useTransition } from "react";
import { inputClass } from "@/components/autosave";
import { fillRoster } from "../../roster-actions";

type SeasonOption = { id: string; name: string };

/** "Fill from last season" and "Fill from…" (any other season). */
export function FillRoster({
  leagueSlug,
  seasonSlug,
  last,
  others,
  disabled,
}: {
  leagueSlug: string;
  seasonSlug: string;
  /** The season right before this one */
  last: SeasonOption | null;
  /** Every other season, newest first */
  others: SeasonOption[];
  disabled: boolean;
}) {
  const [choice, setChoice] = useState("");
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ error?: string; message?: string } | null>(null);
  const none = others.length === 0;

  function fill(season: SeasonOption) {
    if (
      !confirm(`Replace this roster with ${season.name}'s players and their positions? Captains and package-deal partners stay checked in.`)
    )
      return;
    start(async () => {
      setNote(null);
      const r = await fillRoster(leagueSlug, seasonSlug, season.id);
      setNote(
        r.error
          ? { error: r.error }
          : {
              message: `Filled from ${season.name}: ${r.count} players checked in.${r.skipped ? ` ${r.skipped} skipped (missing contact info the league needs).` : ""}${r.inactive ? ` ${r.inactive} inactive left out.` : ""}`,
            },
      );
    });
  }

  const button =
    "rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || pending || !last}
          title={!last ? "No earlier season yet" : undefined}
          onClick={() => last && fill(last)}
          className={button}
        >
          Fill from last season{last ? ` (${last.name})` : ""}
        </button>
        <span className="flex items-center gap-2">
          <select
            value={choice}
            disabled={disabled || pending || none}
            onChange={(e) => setChoice(e.target.value)}
            aria-label="Season to fill from"
            className={`${inputClass} py-1.5 text-sm disabled:opacity-40`}
          >
            <option value="">Fill from previous season…</option>
            {others.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={disabled || pending || !choice}
            onClick={() => {
              const s = others.find((o) => o.id === choice);
              if (s) fill(s);
            }}
            className={button}
          >
            {pending ? "Filling…" : "Fill"}
          </button>
        </span>
      </div>
      {note?.error && <p className="text-sm text-red-600 dark:text-red-400">{note.error}</p>}
      {note?.message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{note.message}</p>}
    </div>
  );
}
