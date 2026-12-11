"use client";

import { DndContext, KeyboardSensor, MouseSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState } from "react";
import { SelectedTouchSensor, mergeHandlers, useHold } from "@/components/hold-select";
import { useUndoToast } from "@/components/undo-toast";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { savePriorityList } from "./actions";

/** A captain's private priority list for one of their teams, saved as it changes. */
export interface MyList {
  teamId: string;
  /** Ranked player ids, best first */
  ids: string[];
  rank: (playerId: string) => number | null;
  toggle: (playerId: string) => void;
  remove: (playerId: string) => void;
  reorder: (ids: string[]) => void;
  saving: boolean;
  error: string | null;
}

export function useMyList(data: BoardData): MyList | null {
  const teamId = data.viewer.captainOf[0] ?? null;
  const fromServer = (teamId && data.captain?.lists[teamId]) || [];
  const [ids, setIds] = useState<string[]>(fromServer);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editable = data.season.status !== "locked" && !data.season.archived;

  // Save shortly after the last change, so dragging around doesn't send a request per move
  function update(next: string[]) {
    setIds(next);
    if (!teamId || !editable) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaving(true);
      const r = await savePriorityList(data.league.slug, data.season.slug, teamId, next);
      setSaving(false);
      setError(r.error ?? null);
    }, 600);
  }
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!teamId) return null;
  return {
    teamId,
    ids,
    rank: (id) => {
      const i = ids.indexOf(id);
      return i === -1 ? null : i + 1;
    },
    toggle: (id) => update(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]),
    remove: (id) => update(ids.filter((x) => x !== id)),
    reorder: update,
    saving,
    error,
  };
}

/** "+ List" / "#3" button on a player row. */
export function ListToggle({ list, playerId }: { list: MyList; playerId: string }) {
  const rank = list.rank(playerId);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        list.toggle(playerId);
      }}
      title={rank ? "Remove from my list" : "Add to my list"}
      aria-label={rank ? `Remove from my list (#${rank})` : "Add to my list"}
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
        rank
          ? "bg-emerald-600 text-white hover:bg-emerald-700"
          : "border border-neutral-300 text-neutral-500 hover:border-emerald-500 hover:text-emerald-700 dark:border-neutral-700"
      }`}
    >
      {rank ? `#${rank}` : "+ List"}
    </button>
  );
}

/** My list, in order: drag to rearrange (mouse, touch or keyboard). Taken players are greyed out. */
export function MyListView({
  list,
  data,
  colorOf,
  onOpen,
  takenBy,
}: {
  list: MyList;
  data: BoardData;
  colorOf: (id: string | null) => string | undefined;
  onOpen: (id: string) => void;
  /** Team name for players already drafted */
  takenBy: (id: string) => string | undefined;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Phones: hold ⠿ to select a row, then press again and drag (swiping never moves anything)
    useSensor(SelectedTouchSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const undo = useUndoToast();
  const [selected, setSelected] = useState<string | null>(null);
  // Players the team can no longer take drop off (taken players stay, crossed out)
  const eligible = new Set(data.captain?.eligible[list.teamId] ?? []);
  const ids = list.ids.filter((id) => data.players[id] && (eligible.has(id) || takenBy(id)));

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    setSelected(null);
    const before = list.ids;
    const from = ids.indexOf(String(e.active.id));
    const to = ids.indexOf(String(e.over.id));
    list.reorder(arrayMove(ids, from, to));
    undo.show(`Moved ${data.players[String(e.active.id)]?.name} to #${to + 1}`, () => list.reorder(before));
  }

  function remove(id: string) {
    const before = list.ids;
    list.remove(id);
    undo.show(`Removed ${data.players[id]?.name} from your list`, () => list.reorder(before));
  }

  if (!ids.length) {
    return (
      <p className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
        Your list is empty. Tap <span className="font-semibold">+ List</span> next to players to rank who you want. Only you can see it.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-500">
        Drag ⠿ to reorder (on a phone, hold ⠿ first to select the row). Only you can see this list.
        {list.saving ? " Saving…" : ""}
        {list.error && <span className="text-red-600"> {list.error}</span>}
      </p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-1.5">
            {ids.map((id, i) => (
              <SortableRow
                key={id}
                id={id}
                index={i}
                player={data.players[id]}
                color={colorOf(id)}
                taken={takenBy(id)}
                onOpen={onOpen}
                onRemove={() => remove(id)}
                selected={selected === id}
                onSelect={() => setSelected(id)}
                onUnselect={() => setSelected(null)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {undo.element}
    </div>
  );
}

function SortableRow({
  id,
  index,
  player,
  color,
  taken,
  onOpen,
  onRemove,
  selected,
  onSelect,
  onUnselect,
}: {
  id: string;
  index: number;
  player: BoardPlayer;
  color?: string;
  taken?: string;
  onOpen: (id: string) => void;
  onRemove: () => void;
  selected: boolean;
  onSelect: () => void;
  onUnselect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const hold = useHold(onSelect);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, ...(color ? { backgroundColor: `${color}1a` } : {}) }}
      className={`flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 dark:border-neutral-800 dark:bg-neutral-950 ${
        isDragging || selected ? "relative z-10 scale-[1.02] shadow-lg ring-2 ring-emerald-500" : ""
      } ${taken && !selected ? "opacity-45" : ""}`}
    >
      <span className="relative">
        <button
          type="button"
          data-selected={selected ? "true" : "false"}
          {...attributes}
          {...mergeHandlers(listeners, hold)}
          aria-label={`Move ${player.name}`}
          // Selected: the finger drags instead of scrolling
          className={`cursor-grab select-none px-1 text-lg leading-none [-webkit-touch-callout:none] active:cursor-grabbing ${
            selected ? "touch-none text-emerald-600" : "text-neutral-400"
          }`}
        >
          ⠿
        </button>
        {selected && (
          <button
            type="button"
            aria-label={`Unselect ${player.name}`}
            onClick={onUnselect}
            className="absolute -left-3 -top-3 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-800 text-[10px] text-white shadow"
          >
            ✕
          </button>
        )}
      </span>
      <span className="w-6 text-right text-sm font-semibold text-neutral-500">{index + 1}</span>
      <button type="button" onClick={() => onOpen(id)} className="min-w-0 flex-1 text-left">
        <span className={`block truncate ${taken ? "line-through" : ""}`}>{player.name}</span>
        {taken && <span className="block text-xs text-neutral-500">Taken by {taken}</span>}
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${player.name} from my list`}
        title="Remove from my list"
        className="rounded-md px-2 py-1 text-xs text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
      >
        Remove
      </button>
    </li>
  );
}

/** Opens a group text to these numbers (iPhone and Android write the address list differently). */
function groupText(phones: string[]) {
  const clean = phones.map((p) => p.replace(/[^\d+]/g, "")).filter(Boolean);
  const ios = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && "ontouchend" in document;
  window.location.href = ios ? `sms://open?addresses=${clean.join(",")}` : `sms:${clean.join(",")}`;
}

/** One contact card per teammate (vCard), so phones offer "Add all contacts". */
function saveContacts(data: BoardData, teamName: string, ids: string[]) {
  const esc = (v: string) =>
    v
      .replace(/\\/g, "\\\\")
      .replace(/[,;]/g, (c) => `\\${c}`)
      .replace(/\n/g, " ");
  const cards = ids.map((id) => {
    const p = data.players[id];
    const c = data.captain?.contacts[id];
    const last = p.name.slice(p.firstName.length).trim();
    return [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `N:${esc(last)};${esc(p.firstName)};;;`,
      `FN:${esc(p.name)}`,
      c?.phone && `TEL;TYPE=CELL:${c.phone}`,
      c?.email && `EMAIL;TYPE=INTERNET:${c.email}`,
      `ORG:${esc(data.league.name)}`,
      `NOTE:${esc(`${teamName} · ${data.league.name} ${data.season.name}`)}`,
      "END:VCARD",
    ]
      .filter(Boolean)
      .join("\r\n");
  });
  const url = URL.createObjectURL(new Blob([cards.join("\r\n")], { type: "text/vcard" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${teamName.replace(/[^\w ]+/g, "").trim() || "Team"}.vcf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The captain themself (not added to their own contacts). */
function myPlayerId(data: BoardData, teamId: string): string | undefined {
  return data.teams.find((t) => t.id === teamId)?.captainId;
}

/** The captain's own team: everyone's contact info, plus Text team / Email team once the draft is done. */
export function TeamSummary({ data, teamId, members }: { data: BoardData; teamId: string; members: string[] }) {
  const team = data.teams.find((t) => t.id === teamId);
  const contacts = data.captain?.contacts ?? {};
  // Text/Email team once the results are final (locked); trades happen between "draft done" and locked
  const done = data.season.status === "locked";
  const phones = members.map((id) => contacts[id]?.phone).filter((p): p is string => !!p);
  const emails = members.map((id) => contacts[id]?.email).filter((e): e is string => !!e);
  if (!team) return null;

  return (
    <section className="space-y-3 rounded-xl border-2 border-emerald-500 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          Your team: {team.name} <span className="font-normal text-neutral-500">({members.length})</span>
        </h2>
        <span className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              saveContacts(
                data,
                team.name,
                members.filter((id) => id !== myPlayerId(data, teamId)),
              )
            }
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            Add to contacts
          </button>
          {done && (
            <>
              {phones.length > 0 && (
                <button
                  type="button"
                  onClick={() => groupText(phones)}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Text team
                </button>
              )}
              {emails.length > 0 && (
                <a
                  href={`mailto:?bcc=${emails.join(",")}&subject=${encodeURIComponent(`${team.name} · ${data.season.name}`)}`}
                  className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  Email team
                </a>
              )}
            </>
          )}
        </span>
      </div>
      {!done && <p className="-mt-1 text-sm text-neutral-500">Text team shows up once the draft is locked.</p>}
      <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
        {members.map((id) => {
          const c = contacts[id];
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5">
              <span className="font-medium">
                {data.players[id]?.name}
                {id === team.captainId && <span className="ml-1 text-amber-500">★</span>}
              </span>
              <span className="flex flex-wrap gap-x-3 text-neutral-600 dark:text-neutral-300">
                {c?.phone && (
                  <a href={`tel:${c.phone}`} className="hover:underline">
                    {c.phone}
                  </a>
                )}
                {c?.email && (
                  <a href={`mailto:${c.email}`} className="hover:underline">
                    {c.email}
                  </a>
                )}
                {!c?.phone && !c?.email && <span className="text-neutral-400">No contact info</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Trades: between "every team is full" and locked */}
      {data.season.status !== "locked" && <TradeButton allFull={data.season.status === "complete"} />}
    </section>
  );
}

function TradeButton({ allFull }: { allFull: boolean }) {
  const [note, setNote] = useState(false);
  return (
    <div className="space-y-1 border-t border-neutral-200 pt-3 dark:border-neutral-800">
      <button
        type="button"
        disabled={!allFull}
        onClick={() => setNote(true)}
        title={allFull ? undefined : "Trades open once every team is full"}
        className="w-full rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        ⇄ Trade
      </button>
      <p className="text-xs text-neutral-500">
        {!allFull
          ? "Trades open once every team is full."
          : note
            ? "Trades are coming soon."
            : "Propose a trade with another captain before the draft is locked."}
      </p>
    </div>
  );
}
