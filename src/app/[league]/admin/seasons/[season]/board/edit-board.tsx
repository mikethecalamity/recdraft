"use client";

import { Icon } from "@/components/icon";
import { useState, useTransition } from "react";
import { BoardEditor, type EditorPlayer } from "@/components/board-editor";
import { overallPick, spotKey, type BoardShape, type Placement } from "@/lib/board-edit";
import { rearrangeBoard } from "../../board-actions";

/** Drag-and-drop fixes on a started draft; saved all at once. */
export function EditBoard({
  leagueSlug,
  seasonSlug,
  shape,
  teams,
  players,
  initial,
  positionsEnabled,
  limits,
}: {
  leagueSlug: string;
  seasonSlug: string;
  shape: BoardShape;
  teams: string[];
  players: Record<string, EditorPlayer>;
  initial: Placement;
  positionsEnabled: boolean;
  /** Position name → players per team */
  limits: Record<string, number>;
}) {
  const [placement, setPlacement] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  const changed = Object.keys(placement).some((id) => {
    const a = placement[id];
    const b = initial[id];
    return (a ? spotKey(a) : "") !== (b ? spotKey(b) : "");
  });
  const filled = new Set(
    Object.values(placement)
      .filter(Boolean)
      .map((s) => spotKey(s!)),
  );
  const empty: number[] = [];
  for (let t = 0; t < shape.teamCount; t++)
    for (let r = 1; r <= shape.rounds; r++)
      if (!filled.has(spotKey({ team: t, round: r }))) empty.push(overallPick(shape, { team: t, round: r }));
  empty.sort((a, b) => a - b);

  const uneven: string[] = [];
  if (positionsEnabled) {
    teams.forEach((name, i) => {
      const counts: Record<string, number> = {};
      for (const [id, spot] of Object.entries(placement)) {
        const pos = players[id].note;
        if (spot?.team === i && pos) counts[pos] = (counts[pos] ?? 0) + 1;
      }
      const off = Object.entries(limits).filter(([p, n]) => n > 0 && (counts[p] ?? 0) !== n); // blank = any number
      if (off.length) uneven.push(`${name}: ${off.map(([p]) => `${counts[p] ?? 0} ${p}`).join(", ")}`);
    });
  }

  return (
    <div className="space-y-4">
      <p className="-mt-2 text-sm text-neutral-500">
        Fix picks by tapping a player, then where they go: an open spot, another player to swap with, or Undrafted to take them off the
        board. On a computer you can drag too. Captains and package deals (★ <Icon name="link" />) stay put. Nothing changes until you save.
      </p>
      <BoardEditor shape={shape} teams={teams} players={players} placement={placement} onChange={setPlacement} />
      {(empty.length > 0 || uneven.length > 0) && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-amber-700 dark:text-amber-400">
          {empty.length > 0 && (
            <li>
              {empty.length} empty spot{empty.length === 1 ? "" : "s"}: saving reopens (and unlocks) the draft at pick #{empty[0]}.
            </li>
          )}
          {uneven.map((u) => (
            <li key={u}>Positions don&apos;t match: {u}</li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
        {changed && (
          <button
            type="button"
            onClick={() => setPlacement(initial)}
            className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Undo all changes
          </button>
        )}
        <button
          type="button"
          disabled={!changed || saving}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await rearrangeBoard(leagueSlug, seasonSlug, placement);
              if (r?.error) setError(r.error);
            })
          }
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
