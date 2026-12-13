"use client";

import { useState, useTransition } from "react";
import { setAdminPlayer } from "./actions";
import { PickerSheet } from "@/components/picker-sheet";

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
    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-neutral-500">Also a player:</span>
      <PickerSheet
        value={value}
        disabled={pending}
        title="Which player are you?"
        placeholder="Not a player"
        ariaLabel="Also a player"
        onChange={(next) => {
          setValue(next);
          start(async () => {
            const r = await setAdminPlayer(slug, userId, next);
            setState(r.error ?? "saved");
          });
        }}
        options={[{ id: "", name: "Not a player" }, ...players.map((p) => ({ id: p.id, name: p.name }))]}
        className="max-w-[14rem] px-2 py-1 text-sm"
      />
      {state === "saved" ? (
        <span className="text-xs text-emerald-600">Saved</span>
      ) : (
        state !== "idle" && <span className="text-xs text-red-600">{state}</span>
      )}
    </div>
  );
}
