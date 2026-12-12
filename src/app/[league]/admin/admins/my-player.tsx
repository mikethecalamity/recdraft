"use client";

import { useState, useTransition } from "react";
import { setAdminPlayer } from "./actions";

/** Which player this admin is, so they're recognized as that player's captain with their login. */
export function AdminPlayer({
  slug,
  userId,
  playerId,
  players,
}: {
  slug: string;
  userId: string;
  playerId: string;
  players: { id: string; name: string }[];
}) {
  const [value, setValue] = useState(playerId);
  const [state, setState] = useState<"idle" | "saved" | string>("idle");
  const [pending, start] = useTransition();
  return (
    <label className="mt-1 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-neutral-500">Also a player:</span>
      <select
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          start(async () => {
            const r = await setAdminPlayer(slug, userId, next);
            setState(r.error ?? "saved");
          });
        }}
        className="max-w-[14rem] rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
      >
        <option value="">Not a player</option>
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {state === "saved" ? (
        <span className="text-xs text-emerald-600">Saved</span>
      ) : (
        state !== "idle" && <span className="text-xs text-red-600">{state}</span>
      )}
    </label>
  );
}
