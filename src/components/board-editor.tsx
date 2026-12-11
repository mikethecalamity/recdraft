"use client";

import { DndContext, DragOverlay, MouseSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useEffect, useState } from "react";
import { movePlayer, occupants, overallPick, spotKey, type BoardShape, type Placement, type Spot } from "@/lib/board-edit";
import { SelectedTouchSensor, mergeHandlers, useHold } from "./hold-select";
import { useUndoToast } from "./undo-toast";

export interface EditorPlayer {
  name: string;
  /** Position color */
  color?: string;
  /** Captains and package deals: shown with ★ / 🔗 and can't be moved */
  locked?: boolean;
  /** Which icon a locked player gets (default ★) */
  marker?: "captain" | "deal";
  /** Small text under the name, e.g. the position */
  note?: string;
}

/**
 * A draft board you can rearrange: move a player to another spot (swaps with
 * whoever's there), to the Undrafted tray, or from the tray into a spot.
 * Mouse: just drag. Touch: hold a player to select them (✕ unselects), then
 * press again and drag. Every move can be undone from the bar at the bottom.
 */
export function BoardEditor({
  shape,
  teams,
  players,
  placement,
  onChange,
  canMove,
}: {
  shape: BoardShape;
  teams: string[];
  players: Record<string, EditorPlayer>;
  placement: Placement;
  onChange: (next: Placement) => void;
  /** Says why a move isn't allowed (it then snaps back, and the phone buzzes) */
  canMove?: (before: Placement, after: Placement) => string | null;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  // Held on a phone: highlighted and ready to drag
  const [selected, setSelected] = useState<string | null>(null);
  const undo = useUndoToast();
  const [refused, setRefused] = useState<string | null>(null);
  useEffect(() => {
    if (!refused) return;
    const t = setTimeout(() => setRefused(null), 3500);
    return () => clearTimeout(t);
  }, [refused]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(SelectedTouchSensor, { activationConstraint: { distance: 4 } }),
  );
  const at = occupants(placement);
  const locked = new Set(
    Object.entries(players)
      .filter(([, p]) => p.locked)
      .map(([id]) => id),
  );
  const undrafted = Object.keys(placement)
    .filter((id) => !placement[id])
    .sort((a, b) => players[a].name.localeCompare(players[b].name));

  const where = (spot: Spot | null) => (spot ? `${teams[spot.team]}, round ${spot.round}` : "Undrafted");

  /** Moves a player, with an Undo. */
  function move(id: string, to: Spot | null) {
    const next = movePlayer(placement, id, to, locked);
    if (next === placement) return;
    const problem = canMove?.(placement, next);
    if (problem) {
      // Not allowed: the player snaps back where they were
      setRefused(problem);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([40, 40, 40]);
      return;
    }
    setRefused(null);
    setSelected(null);
    const other = to ? at.get(spotKey(to)) : undefined;
    const before = placement;
    onChange(next);
    undo.show(
      other && other !== id ? `Swapped ${players[id].name} and ${players[other].name}` : `Moved ${players[id].name} to ${where(to)}`,
      () => onChange(before),
    );
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const over = e.over?.id ? String(e.over.id) : null;
    if (!over) return; // dropped nowhere: stays selected
    const to: Spot | null = over === "undrafted" ? null : { team: Number(over.split(":")[0]), round: Number(over.split(":")[1]) };
    move(String(e.active.id), to);
  }

  const chip = (id: string) => (
    <Chip
      id={id}
      player={players[id]}
      hidden={dragging === id}
      selected={selected === id}
      onSelect={() => !locked.has(id) && setSelected(id)}
      onUnselect={() => setSelected(null)}
    />
  );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setDragging(String(e.active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="space-y-4">
        {refused && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
            Can&apos;t go there: {refused}
          </p>
        )}
        <p className="text-xs text-neutral-500">
          {selected ? (
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              {players[selected].name} is selected: press and drag them where they go, or tap ✕ to unselect.
            </span>
          ) : (
            "On a phone: hold a player to select them, then press again and drag."
          )}
        </p>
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
                <th className="w-5" aria-hidden />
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
                          {id && chip(id)}
                        </SpotCell>
                      </td>
                    );
                  })}
                  <td
                    className="w-5 text-center align-middle text-sm text-neutral-400 dark:text-neutral-600"
                    title={
                      overallPick(shape, { team: 0, round: r + 1 }) < overallPick(shape, { team: teams.length - 1, round: r + 1 })
                        ? "Picks go left to right"
                        : "Picks go right to left"
                    }
                  >
                    {overallPick(shape, { team: 0, round: r + 1 }) < overallPick(shape, { team: teams.length - 1, round: r + 1 })
                      ? "→"
                      : "←"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Tray count={undrafted.length}>
          {undrafted.map((id) => (
            <div key={id} className="w-40">
              {chip(id)}
            </div>
          ))}
        </Tray>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="w-40 rotate-2 scale-105 shadow-xl">
            <ChipBody player={players[dragging]} selected />
          </div>
        )}
      </DragOverlay>
      {undo.element}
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
        <p className="text-sm text-neutral-500">Move a player here to take them off the board.</p>
      )}
    </div>
  );
}

function Chip({
  id,
  player,
  hidden,
  selected,
  onSelect,
  onUnselect,
}: {
  id: string;
  player: EditorPlayer;
  hidden: boolean;
  selected: boolean;
  onSelect: () => void;
  onUnselect: () => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id, disabled: player.locked });
  const hold = useHold(onSelect);
  return (
    <div
      ref={setNodeRef}
      data-selected={selected ? "true" : "false"}
      {...attributes}
      {...mergeHandlers(listeners, hold)}
      // Selected players take the finger for dragging; everyone else lets the page scroll.
      // No text selection or iPhone copy/share menu while holding.
      className={`relative h-14 select-none [-webkit-touch-callout:none] ${selected ? "touch-none" : ""} ${
        player.locked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
      } ${hidden ? "opacity-30" : ""}`}
    >
      <ChipBody player={player} selected={selected} />
      {selected && (
        <button
          type="button"
          aria-label={`Unselect ${player.name}`}
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onUnselect();
          }}
          className="absolute -right-2 -top-2 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-800 text-xs text-white shadow"
        >
          ✕
        </button>
      )}
    </div>
  );
}

function ChipBody({ player, selected = false }: { player: EditorPlayer; selected?: boolean }) {
  const c = player.color;
  return (
    <div
      className={`relative flex h-14 flex-col justify-center rounded-md border bg-white px-2 transition dark:bg-neutral-900 ${
        selected
          ? "z-10 -translate-y-0.5 border-emerald-500 shadow-lg ring-2 ring-emerald-500"
          : "border-neutral-200 dark:border-neutral-800"
      }`}
      // Position tint over the chip's own (light or dark) background
      style={c ? { backgroundImage: `linear-gradient(${c}2e, ${c}2e)`, borderLeft: `4px solid ${c}` } : undefined}
    >
      {player.locked && (
        <span
          className={`absolute right-1 top-0.5 text-xs ${player.marker === "deal" ? "" : "text-amber-500"}`}
          title={player.marker === "deal" ? "Package deal (stays put)" : "Captain (stays put)"}
        >
          {player.marker === "deal" ? "🔗" : "★"}
        </span>
      )}
      <span className="truncate pr-3 text-sm font-semibold leading-tight">{player.name}</span>
      {player.note && <span className="truncate text-[11px] text-neutral-500">{player.note}</span>}
    </div>
  );
}
