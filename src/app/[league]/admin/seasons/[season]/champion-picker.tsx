"use client";

import { Trophy } from "@/components/trophy";
import { useState, useTransition } from "react";
import { setSeasonChampion } from "../season-actions";

/**
 * 🏆 Season champion: one team, picked once the draft is locked (imported and archived
 * seasons too). Once picked it's shown as text; changing it takes a click on Change and
 * an "Are you sure?".
 */
export function ChampionPicker({
  leagueSlug,
  seasonSlug,
  teams,
  championId,
}: {
  leagueSlug: string;
  seasonSlug: string;
  teams: { id: string; name: string }[];
  championId: string | null;
}) {
  const [current, setCurrent] = useState(championId ?? "");
  const [changing, setChanging] = useState(!championId);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? "";

  function choose(next: string) {
    if (next === current) return;
    // Replacing or clearing a champion asks first
    if (current) {
      const question = next
        ? `Change the champion from ${nameOf(current)} to ${nameOf(next)}?`
        : `Remove ${nameOf(current)} as the champion?`;
      if (!confirm(`${question}\n\nThe crown moves on the draft board and in every player's history.`)) return;
    }
    setNote(null);
    start(async () => {
      const r = await setSeasonChampion(leagueSlug, seasonSlug, next || null);
      if (r.error) return setNote(r.error);
      setCurrent(next);
      setChanging(!next);
      setNote("Saved");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Trophy /> Champion
      </span>
      {!changing && current ? (
        <>
          <span className="font-semibold">{nameOf(current)}</span>
          <button
            type="button"
            onClick={() => {
              setNote(null);
              setChanging(true);
            }}
            className="text-xs text-neutral-500 hover:text-neutral-800 hover:underline dark:hover:text-neutral-200"
          >
            Change
          </button>
        </>
      ) : (
        <>
          <select
            value={current}
            disabled={pending}
            onChange={(e) => choose(e.target.value)}
            aria-label="Season champion"
            className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            <option value="">{current ? "No champion" : "Pick the winning team…"}</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {current && (
            <button type="button" onClick={() => setChanging(false)} className="text-xs text-neutral-500 hover:underline">
              Cancel
            </button>
          )}
        </>
      )}
      {note && <span className={`text-xs ${note === "Saved" ? "text-emerald-600" : "text-red-600"}`}>{note}</span>}
    </div>
  );
}
