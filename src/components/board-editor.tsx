"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import { movePlayer, occupants, overallPick, spotKey, type BoardShape, type Placement, type Spot } from "@/lib/board-edit";

export interface EditorPlayer {
  name: string;
  /** Position color */
  color?: string;
  /** Captains: shown with ★ and can't be moved */
  locked?: boolean;
  /** Small text under the name, e.g. the position */
  note?: string;
}

/**
 * A draft board you can rearrange by dragging: player to another spot (swaps
 * with whoever's there), to the Undrafted tray, or from the tray into a spot.
 * Works with a mouse and with touch.
 */
export function BoardEditor({
  shape,
  teams,
  players,
  placement,
  onChange,
}: {
  shape: BoardShape;
  teams: string[];
  players: Record<string, EditorPlayer>;
  placement: Placement;
  onChange: (next: Placement) => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Hold briefly on phones so the board can still scroll
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );
  const at = occupants(placement);
  const locked = new Set(Object.entries(players).filter(([, p]) => p.locked).map(([id]) => id));
  const undrafted = Object.keys(placement)
    .filter((id) => !placement[id])
    .sort((a, b) => players[a].name.localeCompare(players[b].name));

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const id = String(e.active.id);
    const target = e.over?.id ? String(e.over.id) : null;
    if (!target) return;
    const to: Spot | null = target === "undrafted" ? null : { team: Number(target.split(":")[0]), round: Number(target.split(":")[1]) };
    const next = movePlayer(placement, id, to, locked);
    if (next !== placement) onChange(next);
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setDragging(String(e.active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="space-y-4">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-max border-separate border-spacing-1">
            <thead>
              <tr>
                <th className="w-8" />
                {teams.map((t, i) => (
                  <th key={t} className="min-w-[8rem] px-1 pb-1 text-left align-bottom">
                    <span className="block text-xs font-normal text-neutral-500">#{i + 1}</span>
                    <span className="block truncate text-sm font-bold" title={t}>
                      {t}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: shape.rounds }, (_, r) => (
                <tr key={r}>
                  <th className="pr-1 text-right text-xs font-medium text-neutral-500">R{r + 1}</th>
                  {teams.map((_, t) => {
                    const spot = { team: t, round: r + 1 };
                    const id = at.get(spotKey(spot));
                    return (
                      <td key={t} className="p-0 align-top">
                        <SpotCell spot={spot} overall={overallPick(shape, spot)} blocked={!!id && locked.has(id)}>
                          {id && <Chip id={id} player={players[id]} hidden={dragging === id} />}
                        </SpotCell>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Tray count={undrafted.length}>
          {undrafted.map((id) => (
            <div key={id} className="w-40">
              <Chip id={id} player={players[id]} hidden={dragging === id} />
            </div>
          ))}
        </Tray>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="w-40 rotate-2 shadow-lg">
            <ChipBody player={players[dragging]} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function SpotCell({ spot, overall, blocked, children }: { spot: Spot; overall: number; blocked: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: spotKey(spot), disabled: blocked });
  return (
    <div
      ref={setNodeRef}
      className={`relative h-14 rounded-md ${children ? "" : "border border-dashed border-neutral-300 dark:border-neutral-700"} ${
        isOver ? "ring-2 ring-emerald-500" : ""
      }`}
    >
      {children || <span className="flex h-full items-center justify-center text-xs text-neutral-400">#{overall}</span>}
    </div>
  );
}

function Tray({ count, children }: { count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: "undrafted" });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-24 space-y-2 rounded-xl border-2 border-dashed p-3 ${
        isOver ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30" : "border-neutral-300 dark:border-neutral-700"
      }`}
    >
      <p className="text-sm font-semibold">
        Undrafted <span className="font-normal text-neutral-500">({count})</span>
      </p>
      {count ? (
        <div className="flex flex-wrap gap-2">{children}</div>
      ) : (
        <p className="text-sm text-neutral-500">Drag a player here to take them off the board.</p>
      )}
    </div>
  );
}

function Chip({ id, player, hidden }: { id: string; player: EditorPlayer; hidden: boolean }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id, disabled: player.locked });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`h-14 ${player.locked ? "cursor-default" : "cursor-grab touch-manipulation active:cursor-grabbing"} ${hidden ? "opacity-30" : ""}`}
    >
      <ChipBody player={player} />
    </div>
  );
}

function ChipBody({ player }: { player: EditorPlayer }) {
  const c = player.color;
  return (
    <div
      className="relative flex h-14 flex-col justify-center rounded-md border border-neutral-200 bg-white px-2 dark:border-neutral-800 dark:bg-neutral-900"
      // Position tint over the chip's own (light or dark) background
      style={c ? { backgroundImage: `linear-gradient(${c}2e, ${c}2e)`, borderLeft: `4px solid ${c}` } : undefined}
    >
      {player.locked && (
        <span className="absolute right-1 top-0.5 text-xs text-amber-500" title="Captain (stays put)">
          ★
        </span>
      )}
      <span className="truncate pr-3 text-sm font-semibold leading-tight">{player.name}</span>
      {player.note && <span className="truncate text-[11px] text-neutral-500">{player.note}</span>}
    </div>
  );
}
