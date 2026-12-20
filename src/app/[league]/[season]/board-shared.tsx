"use client";

import { Trophy } from "@/components/trophy";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { initials, photoUrl } from "@/lib/photos";
import { renameTeam } from "./actions";

export type PickContext = {
  /** The viewer can make the current pick (captain on the clock, or an admin) */
  canPick: boolean;
  /** Team on the clock */
  teamName: string;
  /** Players that team can legally take */
  pickable: Set<string>;
  /** Draft this player for the team on the clock (shows on the board right away) */
  draft: (playerId: string) => void;
};

/** When a request gets no answer (offline, or the connection dropped) */
export const NO_CONNECTION = "Couldn't reach RecDraft. Nothing was saved. Check your connection and try again.";

export type ColorOf = (playerId: string | null) => string | undefined;

type BoardTeam = BoardData["teams"][number];

/** Team name; admins and the team's own captain can click it to rename (blank = default name). */
export function TeamName({ data, team, className }: { data: BoardData; team: BoardTeam; className: string }) {
  // Before lock: admins and the team's captain. After lock (until archived): the captain only;
  // admins rename teams on the season's Captains page
  const isCaptain = data.viewer.captainOf.includes(team.id);
  const canEdit = !data.season.archived && (data.season.status === "locked" ? isCaptain : data.viewer.isAdmin || isCaptain);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(team.customName);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const cancelled = useRef(false);

  if (!canEdit) {
    const champion = data.season.championTeamId === team.id;
    return (
      <span className={`flex min-w-0 items-center gap-1 ${className}`} title={champion ? `${team.name}: season champion` : team.name}>
        <span className="truncate">{team.name}</span>
        {champion && <Trophy />}
      </span>
    );
  }
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(team.customName);
          setError(null);
          cancelled.current = false;
          setEditing(true);
        }}
        title="Rename team"
        className={`group flex max-w-full items-center gap-1 text-left ${className}`}
      >
        <span className="truncate">{team.name}</span>
        {data.season.championTeamId === team.id && <Trophy />}
        <span aria-hidden className="text-xs font-normal text-neutral-400 group-hover:text-emerald-600">
          ✎
        </span>
      </button>
    );
  }
  const save = () => {
    if (cancelled.current || value.trim() === team.customName) return setEditing(false);
    start(async () => {
      const r = await renameTeam(data.league.slug, data.season.slug, team.id, value).catch(() => ({ error: NO_CONNECTION }));
      if (r.error) return setError(r.error);
      setEditing(false);
      router.refresh();
    });
  };
  return (
    <span className="block">
      <input
        autoFocus
        value={value}
        maxLength={40}
        disabled={pending}
        placeholder={team.defaultName}
        aria-label="Team name"
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            cancelled.current = true;
            setEditing(false);
          }
        }}
        className={`w-full min-w-0 rounded border border-emerald-500 bg-white px-1 py-0.5 font-sans dark:bg-neutral-900 ${className}`}
      />
      {error && <span className="block text-xs font-normal text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

export function Avatar({ player, size }: { player: BoardPlayer; size: string }) {
  const url = photoUrl(player.photoPath);
  const [first, ...rest] = player.name.split(" ");
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- Supabase Storage photo
    <img src={url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <span
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-neutral-200 font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300`}
    >
      {initials(first, rest.join(" "))}
    </span>
  );
}
