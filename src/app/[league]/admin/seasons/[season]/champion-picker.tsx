"use client";

import { useState, useTransition } from "react";
import { setSeasonChampion } from "../actions";

/** 👑 Season champion: one team, picked once the draft is locked (imported and archived seasons too). */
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
  const [value, setValue] = useState(championId ?? "");
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">👑 Champion</span>
      <select
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const before = value;
          setValue(next);
          setNote(null);
          start(async () => {
            const r = await setSeasonChampion(leagueSlug, seasonSlug, next || null);
            if (r.error) {
              setValue(before);
              setNote(r.error);
            } else setNote("Saved");
          });
        }}
        className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
      >
        <option value="">None yet</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {note && <span className={`text-xs ${note === "Saved" ? "text-emerald-600" : "text-red-600"}`}>{note}</span>}
    </label>
  );
}
