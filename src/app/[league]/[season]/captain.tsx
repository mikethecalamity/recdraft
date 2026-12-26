"use client";

import { Icon } from "@/components/icon";
import { CopyIcon } from "@/components/copy-icon";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState } from "react";
import { useUndoToast } from "@/components/undo-toast";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { savePriorityList } from "./actions";
import { CaptainTrades } from "./trades";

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
  // Numbers count only players still in the queue (taken players, and ones the team can't take any more, drop off),
  // so "Draft #1 in my queue" and the #s on player rows match what My queue shows
  const eligible = new Set(data.captain?.eligible[teamId] ?? []);
  const available = new Set(data.available);
  const live = ids.filter((id) => data.players[id] && eligible.has(id) && available.has(id));
  return {
    teamId,
    ids,
    rank: (id) => {
      const i = live.indexOf(id);
      return i === -1 ? null : i + 1;
    },
    toggle: (id) => update(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]),
    remove: (id) => update(ids.filter((x) => x !== id)),
    reorder: update,
    saving,
    error,
  };
}

/** "+" on a player row: adds them to the bottom of My queue. */
export function ListToggle({ list, playerId }: { list: MyList; playerId: string }) {
  const rank = list.rank(playerId);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        list.toggle(playerId);
      }}
      title={rank ? "Remove from my queue" : "Add to my queue"}
      aria-label={rank ? `Remove from my queue (#${rank})` : "Add to my queue"}
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base font-semibold leading-none ${
        rank
          ? "bg-emerald-600 text-xs text-white hover:bg-emerald-700"
          : "border border-neutral-300 text-neutral-500 hover:border-emerald-500 hover:text-emerald-700 dark:border-neutral-700"
      }`}
    >
      {rank ? `#${rank}` : "+"}
    </button>
  );
}

/** My queue, in order: drag rows up and down (on a phone, hold a row for a moment first). Taken players, and ones the team can no longer take, drop off. */
export function MyListView({
  list,
  data,
  colorOf,
  onOpen,
  takenBy,
  note,
}: {
  list: MyList;
  data: BoardData;
  colorOf: (id: string | null) => string | undefined;
  onOpen: (id: string) => void;
  /** Team name for players already drafted */
  takenBy: (id: string) => string | undefined;
  /** A short line under a player, e.g. "Likely there at #23" */
  note?: (id: string) => { text: string; warn?: boolean } | undefined;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Phones: hold a row ~0.3s, then drag it up or down (a quick swipe still scrolls)
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const undo = useUndoToast();
  // Drafted players, and ones the team can no longer take, drop off the list
  const eligible = new Set(data.captain?.eligible[list.teamId] ?? []);
  const ids = list.ids.filter((id) => data.players[id] && eligible.has(id) && !takenBy(id));

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const before = list.ids;
    const from = ids.indexOf(String(e.active.id));
    const to = ids.indexOf(String(e.over.id));
    list.reorder(arrayMove(ids, from, to));
    undo.show(`Moved ${data.players[String(e.active.id)]?.name} to #${to + 1}`, () => list.reorder(before));
  }

  function remove(id: string) {
    const before = list.ids;
    list.remove(id);
    undo.show(`Removed ${data.players[id]?.name} from your queue`, () => list.reorder(before));
  }

  if (!ids.length) {
    return (
      <p className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
        Your queue is empty. Tap <span className="font-semibold">+</span> next to players on the Players tab to add them. Only you can see
        it.
      </p>
    );
  }
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold">
        My queue <span className="font-normal text-neutral-500">({ids.length})</span>
      </h2>
      <p className="text-sm text-neutral-500">
        Hold and drag to change the order (on a phone, hold a row for a moment first). Only you can see this.
        {list.saving ? " Saving…" : ""}
        {list.error && <span className="text-red-600"> {list.error}</span>}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        // A little buzz when a held row lifts
        onDragStart={() => typeof navigator !== "undefined" && "vibrate" in navigator && navigator.vibrate?.(25)}
        onDragEnd={onDragEnd}
      >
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
                note={note?.(id)}
                onOpen={onOpen}
                onRemove={() => remove(id)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {undo.element}
    </section>
  );
}

function SortableRow({
  id,
  index,
  player,
  color,
  taken,
  note,
  onOpen,
  onRemove,
}: {
  id: string;
  index: number;
  player: BoardPlayer;
  color?: string;
  taken?: string;
  note?: { text: string; warn?: boolean };
  onOpen: (id: string) => void;
  onRemove: () => void;
}) {
  // The whole row drags (after a short hold on a phone)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition, ...(color ? { backgroundColor: `${color}1a` } : {}) }}
      // No text selection or iPhone copy menu while holding
      className={`flex cursor-grab select-none items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 [-webkit-touch-callout:none] active:cursor-grabbing dark:border-neutral-800 dark:bg-neutral-950 ${
        isDragging ? "relative z-10 scale-[1.02] shadow-lg ring-2 ring-emerald-500" : ""
      } ${taken && !isDragging ? "opacity-45" : ""}`}
    >
      <span aria-hidden className="px-1 text-lg leading-none text-neutral-400">
        ⠿
      </span>
      <span className="w-6 text-right text-sm font-semibold text-neutral-500">{index + 1}</span>
      <button type="button" onClick={() => onOpen(id)} className="min-w-0 flex-1 text-left">
        <span className={`block truncate ${taken ? "line-through" : ""}`}>{player.name}</span>
        {taken && <span className="block text-xs text-neutral-500">Taken by {taken}</span>}
        {!taken && note && (
          <span className={`block text-xs ${note.warn ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            {note.text}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${player.name} from my queue`}
        title="Remove from my queue"
        // Matches the + used to add players
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-base font-semibold leading-none text-neutral-500 hover:border-red-500 hover:text-red-600 dark:border-neutral-700"
      >
        −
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

/** "Who would you like to add to contacts?": everyone ticked; untick anyone you already have. */
function ContactsPicker({
  data,
  ids,
  onCancel,
  onAdd,
}: {
  data: BoardData;
  ids: string[];
  onCancel: () => void;
  onAdd: (ids: string[]) => void;
}) {
  const contacts = data.captain?.contacts ?? {};
  const reachable = (id: string) => !!(contacts[id]?.phone || contacts[id]?.email);
  const sorted = [...ids].sort((a, b) => (data.players[a]?.sortKey ?? "").localeCompare(data.players[b]?.sortKey ?? ""));
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(ids.filter(reachable)));
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onCancel]);
  const all = sorted.filter(reachable);
  const toggle = (id: string) =>
    setChosen((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add to contacts"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">Who would you like to add to contacts?</h2>
          <button
            type="button"
            onClick={() => setChosen(chosen.size === all.length ? new Set() : new Set(all))}
            className="shrink-0 text-sm text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {chosen.size === all.length ? "Select none" : "Select all"}
          </button>
        </div>
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {sorted.map((id) => (
            <li key={id}>
              <label className={`flex items-center gap-3 py-2 ${reachable(id) ? "cursor-pointer" : "opacity-50"}`}>
                <input
                  type="checkbox"
                  checked={chosen.has(id)}
                  disabled={!reachable(id)}
                  onChange={() => toggle(id)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{data.players[id]?.name}</span>
                  <span className="block truncate text-xs text-neutral-500">
                    {reachable(id) ? [contacts[id]?.phone, contacts[id]?.email].filter(Boolean).join(" · ") : "No contact info"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            Cancel
          </button>
          <button
            type="button"
            disabled={chosen.size === 0}
            onClick={() => onAdd(sorted.filter((id) => chosen.has(id)))}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            Add {chosen.size} contact{chosen.size === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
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
export function TeamSummary({
  data,
  teamId,
  members,
  title,
}: {
  data: BoardData;
  teamId: string;
  members: string[];
  /** Team name element (with its rename ✎) */
  title?: React.ReactNode;
}) {
  const team = data.teams.find((t) => t.id === teamId);
  // "Add to contacts" asks who first (everyone ticked)
  const [picking, setPicking] = useState<string[] | null>(null);
  const contacts = data.captain?.contacts ?? {};
  // Add to contacts and Text/Email team once the results are final (locked); trades happen between "draft done" and locked
  const done = data.season.status === "locked";
  // Group text / email go to teammates (the captain's own app adds them anyway)
  const others = members.filter((id) => id !== team?.captainId);
  const phones = others.map((id) => contacts[id]?.phone).filter((p): p is string => !!p);
  const emails = others.map((id) => contacts[id]?.email).filter((e): e is string => !!e);
  if (!team) return null;

  // The whole team, grouped by position (league order); the captain first in their group, then by name
  const teammates = members.includes(team.captainId) ? members : [team.captainId, ...members];
  const isMe = (id: string) => id === team.captainId && data.viewer.captainOf.includes(teamId);
  // ★ captain / 🔗 package deal, as on the board (from the board once the draft has started, before that from the set-up spots)
  const markerOf = new Map<string, "captain" | "deal">();
  for (const l of data.locked) markerOf.set(l.playerId, l.marker);
  for (const c of data.board?.grid.flat() ?? []) if (c.playerId && c.marker) markerOf.set(c.playerId, c.marker);
  markerOf.set(team.captainId, "captain");
  const byName = (a: string, b: string) =>
    (b === team.captainId ? 1 : 0) - (a === team.captainId ? 1 : 0) ||
    (data.players[a]?.sortKey ?? "").localeCompare(data.players[b]?.sortKey ?? "");
  const byPosition = [
    ...data.positions.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color as string | null,
      ids: teammates.filter((id) => data.players[id]?.positionId === p.id),
    })),
    {
      id: "none",
      name: "No position",
      color: null,
      ids: teammates.filter((id) => !data.positions.some((p) => p.id === data.players[id]?.positionId)),
    },
  ]
    .filter((g) => g.ids.length)
    .map((g) => ({ ...g, ids: [...g.ids].sort(byName) }));

  return (
    <section className="space-y-3 rounded-xl border-2 border-emerald-500 p-4">
      {picking && (
        <ContactsPicker
          data={data}
          ids={picking}
          onCancel={() => setPicking(null)}
          onAdd={(ids) => {
            saveContacts(data, team.name, ids);
            setPicking(null);
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          Your team: {title ?? team.name} <span className="font-normal text-neutral-500">({members.length})</span>
        </h2>
        <span className="flex flex-wrap gap-2">
          {done && (
            <>
              <button
                type="button"
                onClick={() => setPicking(members.filter((id) => id !== myPlayerId(data, teamId)))}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                Add to contacts
              </button>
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
                  href={`mailto:?bcc=${emails.join(",")}&subject=${encodeURIComponent(`${data.league.name} - ${data.season.name} - ${team.name}`)}`}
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
      {/* The team by position (captain first, without contact info), then by name; phone and email each on their own line */}
      <div className="space-y-3">
        {byPosition.map((group) => (
          <section key={group.id} className="space-y-1">
            {/* No headings when nobody has a position (e.g. positions are off) */}
            {(group.id !== "none" || byPosition.length > 1) && (
              <h3 className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
                {group.color && <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: group.color }} aria-hidden />}
                {group.name} <span className="font-normal">({group.ids.length})</span>
              </h3>
            )}
            <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
              {group.ids.map((id) => {
                const c = contacts[id];
                return (
                  <li key={id} className="min-w-0 py-1.5">
                    <p className="font-medium">
                      {data.players[id]?.name}
                      {isMe(id) && <span className="font-normal text-neutral-500"> (you)</span>}
                      {markerOf.get(id) === "captain" ? (
                        <span className="ml-1 text-amber-500" title="Captain">
                          ★
                        </span>
                      ) : markerOf.get(id) === "deal" ? (
                        <span className="ml-1" title="Package deal">
                          <Icon name="link" label="Package deal" />
                        </span>
                      ) : null}
                    </p>
                    {/* Contact info only once the results are final (locked); not for the captain themself */}
                    {done && id !== team.captainId && (
                      <div className="flex flex-col items-start text-neutral-600 dark:text-neutral-300">
                        {c?.phone && (
                          <span className="inline-flex items-center">
                            <a href={`tel:${c.phone}`} className="hover:underline">
                              {c.phone}
                            </a>
                            <CopyIcon text={c.phone} label="Copy phone" />
                          </span>
                        )}
                        {c?.email && (
                          <span className="inline-flex min-w-0 items-center">
                            <a href={`mailto:${c.email}`} className="min-w-0 break-all hover:underline">
                              {c.email}
                            </a>
                            <CopyIcon text={c.email} label="Copy email" />
                          </span>
                        )}
                        {!c?.phone && !c?.email && <span className="text-neutral-400">No contact info</span>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {/* Trades: between "every team is full" and locked */}
      {data.season.status !== "locked" && <CaptainTrades data={data} teamId={teamId} />}
    </section>
  );
}
