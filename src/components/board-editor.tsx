"use client";

import { Icon } from "@/components/icon";
import { DndContext, DragOverlay, MouseSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useEffect, useRef, useState } from "react";
import { movePlayer, occupants, overallPick, spotKey, type BoardShape, type Placement, type Spot } from "@/lib/board-edit";
import { useUndoToast } from "./undo-toast";
import { trayRows } from "@/lib/tray-rows";

export interface EditorPlayer {
  name: string;
  /** Sort key by the league's default sort (falls back to the name) */
  sortKey?: string;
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
 * Tap (or click) a player to select them, then tap where they go: an empty
 * spot, another player to swap with, or Undrafted. Tap them again to cancel.
 * With a mouse you can also just drag. Every move can be undone from the bar.
 */
export function BoardEditor({
  shape,
  teams,
  players,
  placement,
  onChange,
  canMove,
  draftSpot,
  trayOrder,
  trayNote,
  trayDisabled,
  trayHeader,
  trayColumn,
  aboveTray,
  showUndoToast = true,
}: {
  shape: BoardShape;
  teams: string[];
  players: Record<string, EditorPlayer>;
  placement: Placement;
  onChange: (next: Placement) => void;
  /** Says why a move isn't allowed (it then snaps back, and the phone buzzes) */
  canMove?: (before: Placement, after: Placement) => string | null;
  /** Draft mode: the spot on the clock. Tapping an undrafted player puts them there; the board itself is look-only */
  draftSpot?: Spot | null;
  /** Undrafted players in this order (default: by name) */
  trayOrder?: string[];
  /** Extra text under an undrafted player's name (e.g. "xRank #4") */
  trayNote?: (id: string) => string | undefined;
  /** Undrafted players who can't be picked right now (greyed out) */
  trayDisabled?: (id: string) => boolean;
  /** Shown next to the Undrafted title (e.g. a sort menu) */
  trayHeader?: React.ReactNode;
  /** Undrafted players in columns (e.g. one per position), headed by this */
  trayColumn?: (id: string) => string;
  /** Right above the Undrafted box, at its right edge (e.g. Undo) */
  aboveTray?: React.ReactNode;
  showUndoToast?: boolean;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  // Tapped: highlighted, waiting for where they go
  const [selected, setSelected] = useState<string | null>(null);
  // A drag ends with a click on whatever's under the mouse: ignore that one
  const justDragged = useRef(false);
  const undo = useUndoToast();
  const [refused, setRefused] = useState<string | null>(null);
  useEffect(() => {
    if (!refused) return;
    const t = setTimeout(() => setRefused(null), 3500);
    return () => clearTimeout(t);
  }, [refused]);
  // Mouse only: on phones it's tap to select, tap to place (fingers scroll the page)
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
  const at = occupants(placement);
  const locked = new Set(
    Object.entries(players)
      .filter(([, p]) => p.locked)
      .map(([id]) => id),
  );
  const drafting = draftSpot !== undefined;
  const undrafted = trayOrder
    ? trayOrder.filter((id) => id in placement && !placement[id])
    : Object.keys(placement)
        .filter((id) => !placement[id])
        .sort((a, b) => (players[a].sortKey ?? players[a].name).localeCompare(players[b].sortKey ?? players[b].name));

  const where = (spot: Spot | null) => (spot ? `${teams[spot.team]}, round ${spot.round}` : "Undrafted");

  /** Moves a player, with an Undo. */
  function move(id: string, to: Spot | null) {
    const next = movePlayer(placement, id, to, locked);
    if (next === placement) return;
    const problem = canMove?.(placement, next);
    if (problem) {
      // Not allowed: the player snaps back where they were (and stays selected to try elsewhere)
      setRefused(problem);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([60, 50, 60]);
      return;
    }
    setRefused(null);
    setSelected(null);
    const other = to ? at.get(spotKey(to)) : undefined;
    const before = placement;
    onChange(next);
    if (showUndoToast)
      undo.show(
        other && other !== id ? `Swapped ${players[id].name} and ${players[other].name}` : `Moved ${players[id].name} to ${where(to)}`,
        () => onChange(before),
      );
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 300);
    const over = e.over?.id ? String(e.over.id) : null;
    if (!over) return; // dropped nowhere: stays selected
    const to: Spot | null = over === "undrafted" ? null : { team: Number(over.split(":")[0]), round: Number(over.split(":")[1]) };
    move(String(e.active.id), to);
  }

  /** Tapping a player: select them, unselect them, or (with someone selected) swap into their spot. */
  function tapPlayer(id: string) {
    if (justDragged.current) return;
    // Draft mode: an undrafted player goes straight to the spot on the clock; the board is look-only
    if (drafting) {
      if (!placement[id] && draftSpot && !trayDisabled?.(id)) move(id, draftSpot);
      return;
    }
    if (selected === id) return setSelected(null);
    if (selected) {
      const spot = placement[id];
      if (spot && !locked.has(id)) return move(selected, spot);
      if (!spot) return move(selected, null); // tapped someone in Undrafted: back to Undrafted
    }
    if (!locked.has(id)) setSelected(id);
  }
  /** Tapping an empty spot or the Undrafted box with someone selected. */
  const tapTarget = (to: Spot | null) => selected && !justDragged.current && move(selected, to);

  const chip = (id: string, pick?: number, note?: string, disabled = false) => (
    <Chip
      id={id}
      player={note ? { ...players[id], note: [players[id].note, note].filter(Boolean).join(" · ") } : players[id]}
      hidden={dragging === id}
      selected={selected === id}
      target={!!selected && selected !== id}
      pick={pick}
      dim={disabled}
      noDrag={drafting}
      onTap={() => tapPlayer(id)}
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
          {drafting ? (
            draftSpot ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                On the clock: R{draftSpot.round} · Pick {overallPick(shape, draftSpot)} · {teams[draftSpot.team]}. Tap a player below to
                pick them.
              </span>
            ) : (
              "Every spot is filled."
            )
          ) : selected ? (
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              {players[selected].name} is selected: tap an open spot, a player to swap with, or Undrafted. Tap them again to cancel.
            </span>
          ) : (
            "Tap a player, then tap where they go. On a computer you can also drag."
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
                        <SpotCell
                          spot={spot}
                          overall={overallPick(shape, spot)}
                          blocked={!!id && locked.has(id)}
                          waiting={!!selected}
                          onClock={!!draftSpot && spotKey(draftSpot) === spotKey(spot)}
                          onTap={() => tapTarget(spot)}
                        >
                          {id && chip(id, overallPick(shape, spot))}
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
        {aboveTray && <div className="mb-2 flex justify-end">{aboveTray}</div>}
        <Tray count={undrafted.length} waiting={!!selected && !!placement[selected]} onTap={() => tapTarget(null)} header={trayHeader}>
          <TrayGrid
            groups={
              trayColumn
                ? [...new Set(undrafted.map(trayColumn))].map((label) => ({
                    label,
                    ids: undrafted.filter((id) => trayColumn(id) === label),
                  }))
                : [{ label: null, ids: undrafted }]
            }
            render={(id) => chip(id, undefined, trayNote?.(id), !!trayDisabled?.(id))}
          />
        </Tray>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="w-40 rotate-2 scale-105 shadow-xl">
            <ChipBody player={players[dragging]} selected />
          </div>
        )}
      </DragOverlay>
      {showUndoToast && undo.element}
    </DndContext>
  );
}

function SpotCell({
  spot,
  overall,
  blocked,
  waiting,
  onClock = false,
  onTap,
  children,
}: {
  spot: Spot;
  overall: number;
  blocked: boolean;
  /** Someone's selected: open spots light up as places to tap */
  waiting: boolean;
  /** Draft mode: the next pick */
  onClock?: boolean;
  onTap: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: spotKey(spot), disabled: blocked });
  const open = !children;
  return (
    <div
      ref={setNodeRef}
      onClick={open ? onTap : undefined}
      className={`relative h-14 rounded-md ${
        open
          ? `border border-dashed ${waiting ? "cursor-pointer border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30" : "border-neutral-300 dark:border-neutral-700"}`
          : ""
      } ${isOver ? "ring-2 ring-emerald-500" : ""} ${onClock ? "animate-pulse border-2 border-solid border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40" : ""}`}
    >
      {children || (
        <span
          className={`flex h-full items-center justify-center text-xs ${waiting || onClock ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-neutral-400"}`}
        >
          {onClock ? `On the clock · #${overall}` : `#${overall}`}
        </span>
      )}
    </div>
  );
}

function Tray({
  count,
  waiting,
  onTap,
  header,
  children,
}: {
  count: number;
  waiting: boolean;
  onTap: () => void;
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: "undrafted" });
  return (
    <div
      ref={setNodeRef}
      // Tapping the box (not a player in it) sends the selected player back here
      onClick={(e) => e.target === e.currentTarget && onTap()}
      className={`min-h-24 space-y-2 rounded-xl border-2 border-dashed p-3 ${
        isOver || waiting ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30" : "border-neutral-300 dark:border-neutral-700"
      } ${waiting ? "cursor-pointer" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="pointer-events-none text-sm font-semibold">
          Undrafted <span className="font-normal text-neutral-500">({count})</span>
          {waiting && <span className="ml-2 font-normal text-emerald-700 dark:text-emerald-400">tap here to move them off the board</span>}
        </p>
        {header}
      </div>
      {count ? (
        <div className="flex flex-wrap gap-2" onClick={(e) => e.target === e.currentTarget && onTap()}>
          {children}
        </div>
      ) : (
        <p className="pointer-events-none text-sm text-neutral-500">Move a player here to take them off the board.</p>
      )}
    </div>
  );
}

function Chip({
  id,
  player,
  hidden,
  selected,
  target,
  pick,
  dim = false,
  noDrag = false,
  onTap,
}: {
  id: string;
  player: EditorPlayer;
  hidden: boolean;
  selected: boolean;
  /** Someone else is selected: tapping this one swaps them */
  target: boolean;
  /** Overall pick number when on the board */
  pick?: number;
  /** Can't be picked right now (draft mode: the team on the clock can't take them) */
  dim?: boolean;
  /** Draft mode: taps only */
  noDrag?: boolean;
  onTap: () => void;
}) {
  // Mouse drag still works; taps (and clicks) select and place
  const { setNodeRef, listeners, attributes } = useDraggable({ id, disabled: player.locked || noDrag });
  return (
    <div
      ref={setNodeRef}
      data-selected={selected ? "true" : "false"}
      {...attributes}
      {...listeners}
      role="button"
      aria-pressed={selected}
      aria-label={selected ? `${player.name}, selected` : player.name}
      onClick={onTap}
      className={`relative h-14 select-none [-webkit-touch-callout:none] ${
        player.locked ? (target ? "cursor-not-allowed" : "cursor-default") : "cursor-pointer"
      } ${hidden || dim ? "opacity-30" : ""} ${target && !player.locked ? "rounded-md ring-1 ring-emerald-400/60" : ""}`}
    >
      <ChipBody player={player} selected={selected} pick={pick} />
    </div>
  );
}

export function ChipBody({ player, selected = false, pick }: { player: EditorPlayer; selected?: boolean; pick?: number }) {
  const c = player.color;
  return (
    <div
      className={`relative flex h-14 flex-col justify-center rounded-md border bg-white px-2 transition dark:bg-neutral-900 ${
        selected
          ? "z-10 -translate-y-0.5 border-emerald-500 shadow-lg ring-2 ring-emerald-500"
          : player.locked && player.marker !== "deal"
            ? // Captains: the same amber ring as on the live board
              "border-neutral-200 ring-2 ring-inset ring-amber-500 dark:border-neutral-800"
            : "border-neutral-200 dark:border-neutral-800"
      }`}
      // Position tint over the chip's own (light or dark) background
      style={c ? { backgroundImage: `linear-gradient(${c}2e, ${c}2e)`, borderLeft: `4px solid ${c}` } : undefined}
    >
      {/* Captains and package deals (a deal can be shown without being locked, like in an import's review) */}
      {(player.locked || player.marker === "deal") && (
        <span
          className={`absolute right-1 top-0.5 text-xs ${player.marker === "deal" ? "" : "text-amber-500"}`}
          title={player.marker === "deal" ? "Package deal (stays put)" : "Captain (stays put)"}
        >
          {player.marker === "deal" ? <Icon name="link" label="Package deal (stays put)" /> : "★"}
        </span>
      )}
      {/* Pick number in the corner once they're on the board (like the live board) */}
      {!player.locked && player.marker !== "deal" && pick && (
        <span className="absolute right-1 top-0.5 text-[11px] leading-tight text-neutral-500">#{pick}</span>
      )}
      <span className="truncate pr-6 text-sm font-semibold leading-tight">{player.name}</span>
      {player.note && <span className="truncate text-[11px] text-neutral-500">{player.note}</span>}
    </div>
  );
}

const COLUMN_PX = 176;

/**
 * Undrafted players top to bottom, then the next column, with a line between columns (a heavier one
 * between groups, like positions). Every column is the same height (the longest), filling the width.
 * Phones get one long column instead.
 */
function TrayGrid({ groups, render }: { groups: { label: string | null; ids: string[] }[]; render: (id: string) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = groups.filter((g) => g.ids.length);
  // Phones: one long column, a heading for each group (positions)
  if (width > 0 && width < 600) {
    return (
      <div ref={ref} className="w-full">
        <div className="space-y-4">
          {shown.map((g) => (
            <div key={g.label ?? "all"} className="space-y-2">
              {g.label !== null && (
                <p className="pointer-events-none text-xs font-semibold text-neutral-500">
                  {g.label} <span className="font-normal">({g.ids.length})</span>
                </p>
              )}
              {g.ids.map((id) => (
                <div key={id}>{render(id)}</div>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }
  const fit = Math.max(1, Math.floor((width || COLUMN_PX * 6) / COLUMN_PX));
  const rows = trayRows(
    shown.map((g) => g.ids.length),
    fit,
  );
  return (
    <div ref={ref} className="w-full">
      <div className="flex w-full overflow-x-auto pb-1">
        {shown.map((g, gi) => {
          const cols: string[][] = [];
          for (let i = 0; i < g.ids.length; i += rows) cols.push(g.ids.slice(i, i + rows));
          return (
            <div
              key={g.label ?? "all"}
              className={`min-w-0 space-y-2 ${gi ? "ml-3 border-l-4 border-neutral-400 pl-3 dark:border-neutral-500" : ""}`}
              style={{ flex: `${cols.length} 1 0` }}
            >
              {g.label !== null && (
                <p className="pointer-events-none text-xs font-semibold text-neutral-500">
                  {g.label} <span className="font-normal">({g.ids.length})</span>
                </p>
              )}
              <div className="flex">
                {cols.map((col, ci) => (
                  <div
                    key={ci}
                    className={`min-w-40 flex-1 space-y-2 ${ci ? "ml-3 border-l-[3px] border-neutral-400/60 pl-3 dark:border-neutral-600" : ""}`}
                  >
                    {col.map((id) => (
                      <div key={id}>{render(id)}</div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
