"use client";

import { useState, useTransition } from "react";
import { BoardEditor, type EditorPlayer } from "./board-editor";
import { positionProblem, spotKey, type BoardShape, type Placement } from "@/lib/board-edit";
import type { MockDraft, MockPick } from "@/lib/mock";

export interface LockedSpot {
  teamId: string;
  round: number;
  playerId: string;
}

/** Locked players in their team's column; everyone else from the picks, or Undrafted. */
function placementFor(order: string[], picks: MockPick[], players: Record<string, EditorPlayer>, locked: LockedSpot[]): Placement {
  const placement: Placement = Object.fromEntries(Object.keys(players).map((id) => [id, null]));
  for (const l of locked) placement[l.playerId] = { team: order.indexOf(l.teamId), round: l.round };
  for (const p of picks)
    if (p.playerId in placement && order.includes(p.teamId)) placement[p.playerId] = { team: order.indexOf(p.teamId), round: p.round };
  return placement;
}

function picksFrom(order: string[], placement: Placement, locked: LockedSpot[]): MockPick[] {
  const lockedIds = new Set(locked.map((l) => l.playerId));
  return Object.entries(placement)
    .filter(([id, spot]) => spot && !lockedIds.has(id))
    .map(([id, spot]) => ({ teamId: order[spot!.team], round: spot!.round, playerId: id }));
}

function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Builds a mock draft by hand: pick an order (shuffle or set it), then drag
 * players onto the board. Captains and package deals stay in their spots.
 * Used by league admins now, and meant for captains' own mocks later: saving
 * and deleting are passed in.
 */
export function MockDraftEditor({
  teams,
  shape,
  players,
  locked,
  limits,
  initial,
  onSave,
  onDelete,
  savedMessage = "Saved: it's on the draft board for everyone to see.",
  startFrom,
}: {
  teams: { id: string; name: string }[];
  shape: Omit<BoardShape, "teamCount">;
  /** Everyone up for drafting, plus captains and package deals (locked) */
  players: Record<string, EditorPlayer>;
  locked: LockedSpot[];
  /** Position name → players per team (0 = any number) */
  limits: Record<string, number>;
  initial: MockDraft | null;
  onSave: (mock: MockDraft) => Promise<{ error?: string } | void>;
  onDelete?: () => Promise<{ error?: string } | void>;
  /** Shown after saving */
  savedMessage?: string;
  /** e.g. the league's mock, offered as a starting point */
  startFrom?: { label: string; mock: MockDraft };
}) {
  const [order, setOrder] = useState<string[] | null>(initial?.order ?? null);
  const [placement, setPlacement] = useState<Placement | null>(
    initial ? placementFor(initial.order, initial.picks, players, locked) : null,
  );
  const [saved, setSaved] = useState(() => (initial ? JSON.stringify(initial) : ""));
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function begin(next: string[], picks: MockPick[] = []) {
    setOrder(next);
    setPlacement(placementFor(next, picks, players, locked));
    setNotice(null);
  }

  if (!order || !placement)
    return (
      <OrderStep
        teams={teams}
        onDone={begin}
        startFrom={startFrom && { label: startFrom.label, use: () => begin(startFrom.mock.order, startFrom.mock.picks) }}
      />
    );

  const name = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const current: MockDraft = { order, picks: picksFrom(order, placement, locked) };
  const changed = JSON.stringify(current) !== saved;
  const fullShape: BoardShape = { ...shape, teamCount: order.length };

  // Position counts for teams that are full (a team mid-draft is expected to be off)
  const uneven: string[] = [];
  const quotas = Object.entries(limits).filter(([, n]) => n > 0);
  if (quotas.length) {
    order.forEach((teamId, i) => {
      const mine = Object.entries(placement).filter(([, s]) => s?.team === i);
      if (mine.length < shape.rounds) return;
      const counts: Record<string, number> = {};
      for (const [id] of mine) if (players[id].note) counts[players[id].note!] = (counts[players[id].note!] ?? 0) + 1;
      const off = quotas.filter(([p, n]) => (counts[p] ?? 0) !== n);
      if (off.length) uneven.push(`${name(teamId)}: ${off.map(([p, n]) => `${counts[p] ?? 0} ${p} (needs ${n})`).join(", ")}`);
    });
  }
  const filled = new Set(
    Object.values(placement)
      .filter(Boolean)
      .map((s) => spotKey(s!)),
  ).size;

  return (
    <div className="space-y-4">
      <p className="-mt-2 text-sm text-neutral-500">
        Tap a player, then tap where they go (an open spot, another player to swap, or Undrafted). On a computer you can drag too. Captains
        and package deals (★ 🔗) stay put. {filled} of {order.length * shape.rounds} spots filled.
      </p>
      <BoardEditor
        shape={fullShape}
        teams={order.map(name)}
        players={players}
        placement={placement}
        onChange={setPlacement}
        // Moves that break a team's position counts snap back
        canMove={(before, after) => positionProblem(before, after, (id) => players[id]?.note, limits, shape.rounds, order.map(name))}
      />
      {uneven.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-amber-700 dark:text-amber-400">
          {uneven.map((u) => (
            <li key={u}>Positions don&apos;t match: {u}</li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {notice && !changed && <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
        {onDelete && saved && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              confirm("Delete this mock draft? It comes off the draft board for everyone.") &&
              start(async () => {
                setError(null);
                const r = await onDelete();
                if (r?.error) setError(r.error);
              })
            }
            className="rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            Delete
          </button>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setClearing(true)}
          className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={!changed || pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await onSave(current);
              if (r?.error) return setError(r.error);
              setSaved(JSON.stringify(current));
              setNotice(savedMessage);
            })
          }
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save mock draft"}
        </button>
      </div>

      {clearing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={() => setClearing(false)}
        >
          <div
            role="dialog"
            aria-label="Start over"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-bold">Start over?</h2>
              <p className="text-sm text-neutral-500">
                Everyone goes back to Undrafted except captains and package deals. Should the captains stay in the spots they&apos;re in?
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlacement(placementFor(order, [], players, locked));
                  setClearing(false);
                }}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Yes, keep this draft order
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrder(null);
                  setPlacement(null);
                  setClearing(false);
                }}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                No, pick a new draft order
              </button>
              <button type="button" onClick={() => setClearing(false)} className="rounded-lg px-4 py-2 text-sm text-neutral-500">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shuffle, or tap teams in order. Only for this mock: the real draft's order is set when it starts. */
function OrderStep({
  teams,
  onDone,
  startFrom,
}: {
  teams: { id: string; name: string }[];
  onDone: (order: string[]) => void;
  startFrom?: { label: string; use: () => void };
}) {
  const [mode, setMode] = useState<"ask" | "fixed">("ask");
  const [order, setOrder] = useState<string[]>([]);
  const name = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  // The chosen card lights up for a moment before the next step, so the tap shows (on phones too)
  const [chosen, setChosen] = useState<string | null>(null);
  const choose = (key: string, then: () => void) => {
    setChosen(key);
    setTimeout(then, 180);
  };
  const lit = (key: string) => (chosen === key ? " border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40" : "");

  if (mode === "ask") {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-semibold">Draft order for this mock</h2>
          <p className="text-sm text-neutral-500">Only for this mock: the real draft order is set when the draft starts.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {startFrom && (
            <button
              type="button"
              onClick={() => choose("start", startFrom.use)}
              className={`rounded-xl border border-emerald-500 p-4 text-left hover:bg-emerald-50 sm:col-span-2 dark:hover:bg-emerald-950/40${lit("start")}`}
            >
              <span className="block font-semibold">📋 {startFrom.label}</span>
              <span className="text-sm text-neutral-500">Same order and picks, then change whatever you like</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => choose("shuffle", () => onDone(shuffled(teams.map((t) => t.id))))}
            className={`rounded-xl border border-neutral-300 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40${lit("shuffle")}`}
          >
            <span className="block font-semibold">🔀 Shuffle</span>
            <span className="text-sm text-neutral-500">Random order</span>
          </button>
          <button
            type="button"
            onClick={() => choose("fixed", () => setMode("fixed"))}
            className={`rounded-xl border border-neutral-300 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40${lit("fixed")}`}
          >
            <span className="block font-semibold">↕ Fixed order</span>
            <span className="text-sm text-neutral-500">Tap teams in the order they pick</span>
          </button>
        </div>
      </div>
    );
  }

  const remaining = teams.filter((t) => !order.includes(t.id));
  return (
    <div className="space-y-4">
      {order.length > 0 && (
        <ol className="space-y-1">
          {order.map((id, i) => (
            <li key={id} className="flex items-center gap-3 rounded-lg bg-emerald-50 px-3 py-2 dark:bg-emerald-950/40">
              <span className="w-6 text-right font-mono font-semibold">{i + 1}</span>
              <span className="flex-1">{name(id)}</span>
              <button
                type="button"
                onClick={() => setOrder((o) => o.filter((x) => x !== id))}
                aria-label={`Take ${name(id)} out of the order`}
                className="px-2 text-lg leading-none text-neutral-400 hover:text-red-600"
              >
                ×
              </button>
            </li>
          ))}
        </ol>
      )}
      {remaining.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-neutral-500">Pick #{order.length + 1}: tap a team</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {remaining.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOrder((o) => [...o, t.id])}
                className="rounded-lg border border-neutral-300 px-4 py-3 text-left font-medium hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40"
              >
                {t.name}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <div className="flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => (order.length ? setOrder([]) : setMode("ask"))}
          className="rounded-lg px-3 py-2 text-sm text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          {order.length ? "Start over" : "Back"}
        </button>
        <button
          type="button"
          disabled={remaining.length > 0}
          onClick={() => onDone(order)}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Use this order
        </button>
      </div>
    </div>
  );
}
