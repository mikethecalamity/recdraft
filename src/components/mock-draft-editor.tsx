"use client";

import { firstNameKey, lastNameKey, leagueAz } from "@/lib/name-order";
import { useEffect, useRef, useState, useTransition } from "react";
import { BoardEditor, type EditorPlayer } from "./board-editor";
import { movePlayer, overallPick, positionProblem, spotKey, type BoardShape, type Placement } from "@/lib/board-edit";
import type { SortData } from "@/lib/sort-data";
import {
  buildPickOrder,
  canTeamTake,
  dealGroup,
  forcedPicks,
  initialLockedPicks,
  shuffleDraftSlotsWithin,
  simulateByRank,
  type SeasonSetup,
} from "@/lib/draft";
import { mockRuleProblem } from "@/lib/mock-rules";
import { withOrder } from "@/lib/mock";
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

/** Every spot on the board has someone */
function isFull(placement: Placement, spots: number): boolean {
  return (
    new Set(
      Object.values(placement)
        .filter(Boolean)
        .map((s) => spotKey(s!)),
    ).size >= spots
  );
}

/** The Undrafted list in the chosen order (like the board's Players tab); unknowns last */
function sortPlayers(ids: string[], players: Record<string, EditorPlayer>, sort: string, data?: SortData): string[] {
  const name = (id: string) => players[id].sortKey ?? players[id].name;
  const field = sort.startsWith("field:") ? data?.fields.find((f) => f.id === sort.slice(6)) : undefined;
  const num = (v: number | undefined) => v ?? Infinity;
  return [...ids].sort((a, b) => {
    let d = 0;
    if (sort === "position") d = (players[a].note ?? "~").localeCompare(players[b].note ?? "~");
    else if (sort === "first") d = firstNameKey(players[a].name).localeCompare(firstNameKey(players[b].name));
    else if (sort === "last") d = lastNameKey(players[a].name).localeCompare(lastNameKey(players[b].name));
    else if (sort === "avg") d = num(data?.avg[a]) - num(data?.avg[b]);
    else if (sort === "xrank") d = num(data?.xrank[a]) - num(data?.xrank[b]);
    else if (field) {
      const x = data?.values[a]?.[field.id] ?? "";
      const y = data?.values[b]?.[field.id] ?? "";
      if (!x || !y) d = Number(!x) - Number(!y);
      else d = field.type === "number" ? (Number(y) || 0) - (Number(x) || 0) : x.localeCompare(y, undefined, { numeric: true });
    }
    return (Number.isNaN(d) ? 0 : d) || name(a).localeCompare(name(b));
  });
}

/** The value under each undrafted name for the chosen sort */
function sortNote(id: string, sort: string, data?: SortData): string | undefined {
  if (!data) return undefined;
  if (sort === "avg") return data.avg[id] !== undefined ? `avg #${data.avg[id]}` : "??";
  if (sort === "xrank") return data.xrank[id] ? `xRank #${data.xrank[id]}` : "??";
  if (sort.startsWith("field:")) {
    const f = data.fields.find((x) => x.id === sort.slice(6));
    return f ? `${f.name}: ${data.values[id]?.[f.id] || "??"}` : undefined;
  }
  return undefined;
}

/** A random order that keeps every captain inside their pick limit (plain shuffle if the limits can't all fit) */
function randomOrder(teams: { id: string; min?: number | null; max?: number | null }[]): string[] {
  const ids = teams.map((t) => t.id);
  const slots = shuffleDraftSlotsWithin(ids, Object.fromEntries(teams.map((t) => [t.id, { min: t.min, max: t.max }])));
  return slots ? [...ids].sort((a, b) => slots[a] - slots[b]) : shuffled(ids);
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
  deleteWarning = "It comes off the draft board for everyone.",
  savedMessage = "Saved: it's on the draft board for everyone to see.",
  startFrom,
  sortData,
  setup,
  onShare,
  ownTeam,
}: {
  /** min/max: the captain's pick limit ("Picks 1–4") */
  teams: { id: string; name: string; min?: number | null; max?: number | null }[];
  shape: Omit<BoardShape, "teamCount">;
  /** Everyone up for drafting, plus captains and package deals (locked) */
  players: Record<string, EditorPlayer>;
  locked: LockedSpot[];
  /** Position name → players per team (0 = any number) */
  limits: Record<string, number>;
  initial: MockDraft | null;
  onSave: (mock: MockDraft) => Promise<{ error?: string } | void>;
  onDelete?: () => Promise<{ error?: string } | void>;
  /** What Delete warns about (it can't be undone) */
  deleteWarning?: string;
  /** Shown after saving */
  savedMessage?: string;
  /** e.g. the league's mock, offered as a starting point */
  startFrom?: { label: string; mock: MockDraft };
  /** Sorts for the Undrafted list, like the board's Players tab */
  sortData?: SortData;
  /** The season setup: Draft mode fills in picks with only one possible outcome, like the real draft */
  setup?: SeasonSetup;
  /** Share a read-only link to this mock (own mocks only) */
  onShare?: () => Promise<{ link?: string; error?: string }>;
  /** A captain's own mock: their team, which turns on Auto draft (everyone else is picked by rank) */
  ownTeam?: string;
}) {
  const shapeProp = shape;
  const [order, setOrder] = useState<string[] | null>(initial?.order ?? null);
  const [placement, setPlacement] = useState<Placement | null>(
    initial ? placementFor(initial.order, initial.picks, players, locked) : null,
  );
  const [saved, setSaved] = useState(() => (initial ? JSON.stringify(initial) : ""));
  const [clearing, setClearing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Draft: tap players and they fill spots in pick order. Auto draft: the same, but only for your own
  // team; everyone else is picked by rank. Arrange: tap (or drag) anyone anywhere.
  const [mode, setMode] = useState<"draft" | "auto" | "arrange">(() =>
    initial && isFull(placementFor(initial.order, initial.picks, players, locked), initial.order.length * shape.rounds)
      ? "arrange"
      : "draft",
  );
  // Auto draft's order: xRank, else average pick, else names
  const ranking = sortPlayers(
    Object.keys(players),
    players,
    sortData && Object.keys(sortData.xrank).length ? "xrank" : sortData && Object.keys(sortData.avg).length ? "avg" : "first",
    sortData,
  );
  // Earlier boards, for Undo (this visit only)
  const [history, setHistory] = useState<Placement[]>([]);
  const [sort, setSort] = useState<string>(() => {
    const any = Object.values(players);
    return any.some((p) => p.note) ? "position" : leagueAz(any[0]?.name ?? "", any[0]?.sortKey);
  });

  // Autosave: every change saves itself a moment later (and when they leave the page), so nothing's lost
  const currentJson = order && placement ? JSON.stringify({ order, picks: picksFrom(order, placement, locked) }) : null;
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveRef = useRef(onSave);
  const pendingRef = useRef<{ json: string | null; saved: string }>({ json: null, saved: "" });
  useEffect(() => {
    saveRef.current = onSave;
    pendingRef.current = { json: currentJson, saved };
  });
  useEffect(() => {
    if (!currentJson || currentJson === saved) return;
    const t = setTimeout(async () => {
      setSaveState("saving");
      const r = await saveRef.current(JSON.parse(currentJson) as MockDraft);
      if (r?.error) {
        setError(r.error);
        setSaveState("error");
        return;
      }
      setError(null);
      setSaved(currentJson);
      setSaveState("saved");
    }, 600);
    return () => clearTimeout(t);
  }, [currentJson, saved]);
  useEffect(() => {
    // Leaving or switching away before the timer fires: save right away
    const flush = () => {
      const { json, saved: last } = pendingRef.current;
      if (json && json !== last) void saveRef.current(JSON.parse(json) as MockDraft);
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  function begin(next: string[], picks: MockPick[] = []) {
    setOrder(next);
    const fresh = placementFor(next, picks, players, locked);
    setPlacement(fresh);
    setHistory([]);
    setMode(isFull(fresh, next.length * shape.rounds) ? "arrange" : "draft");
    setNotice(null);
  }
  /** Every change goes through here, so Undo can step back */
  function change(next: Placement) {
    if (placement) setHistory((h) => [...h.slice(-199), placement]);
    setPlacement(next);
    setAutoFilled([]);
  }
  // Players Draft mode placed on its own (only one possible pick), shown once
  const [autoFilled, setAutoFilled] = useState<string[]>([]);
  // A package-deal partner waiting for a round (asked like the real draft asks an admin)
  const [dealPrompt, setDealPrompt] = useState<{ next: Placement; team: number; partners: string[]; draft: boolean } | null>(null);

  /** The real draft's rules (positions, package deals, no position), then saved; Draft mode adds forced picks */
  function finish(next: Placement, draft: boolean) {
    if (!order || !placement) return;
    const nameOf = (id: string) => players[id]?.name ?? "";
    const teamNames = order.map((id) => teams.find((t) => t.id === id)?.name ?? "");
    const problem =
      (setup ? mockRuleProblem(setup, next, nameOf) : null) ??
      positionProblem(placement, next, (id) => players[id]?.note, limits, shapeProp.rounds, teamNames);
    if (problem) return setError(`Can't go there: ${problem}`);
    setError(null);
    if (!draft || !setup) return change(next);
    const ordered = withOrder(setup, order);
    const slots = buildPickOrder(ordered);
    const overallOf = (teamId: string, round: number) => slots.find((s) => s.teamId === teamId && s.round === round)?.overall ?? 0;
    const picks = [
      ...initialLockedPicks(slots),
      ...picksFrom(order, next, locked).map((p) => ({ ...p, overall: overallOf(p.teamId, p.round) })),
    ];
    const forced = forcedPicks(ordered, slots, picks).filter((f) => f.playerId in next);
    const filled = { ...next };
    for (const f of forced) filled[f.playerId] = { team: order.indexOf(f.teamId), round: f.round };
    change(mode === "auto" ? othersByRank(filled) : filled);
    if (forced.length) setAutoFilled(forced.map((f) => f.playerId));
  }

  /** Auto draft: every other team picks by rank until it's this captain's turn again */
  function othersByRank(from: Placement): Placement {
    if (!setup || !order || !ownTeam) return from;
    const ordered = withOrder(setup, order);
    const slots = buildPickOrder(ordered);
    const overallOf = (teamId: string, round: number) => slots.find((s) => s.teamId === teamId && s.round === round)?.overall ?? 0;
    const picks = [
      ...initialLockedPicks(slots),
      ...picksFrom(order, from, locked).map((p) => ({ ...p, overall: overallOf(p.teamId, p.round) })),
    ];
    const out = { ...from };
    for (const p of simulateByRank(ordered, slots, picks, ranking, (slot) => slot.teamId === ownTeam)) {
      if (p.playerId in out) out[p.playerId] = { team: order.indexOf(p.teamId), round: p.round };
    }
    return out;
  }

  function chooseMode(m: "draft" | "auto" | "arrange") {
    setMode(m);
    // Switching to Auto draft: catch the other teams up to this captain's next pick
    if (m === "auto" && placement) {
      const next = othersByRank(placement);
      if (JSON.stringify(next) !== JSON.stringify(placement)) change(next);
    }
  }

  /**
   * Package deals: a player sent to Undrafted takes their partners along; a player placed on a team
   * whose partners aren't on it yet asks which round each partner goes in.
   */
  function followDeals(next: Placement, draft: boolean) {
    if (!setup || !placement) return finish(next, draft);
    const out = { ...next };
    const moved = Object.keys(next).filter((id) => (next[id] ? spotKey(next[id]!) : "") !== (placement[id] ? spotKey(placement[id]!) : ""));
    for (const id of moved) {
      const partners = dealGroup(setup, id).filter((p) => p in out);
      if (!partners.length) continue;
      const spot = out[id];
      if (!spot) {
        for (const p of partners) out[p] = null;
        continue;
      }
      const need = partners.filter((p) => out[p]?.team !== spot.team);
      if (need.length) {
        // They'll be placed by the prompt: off the board until then
        for (const p of need) out[p] = null;
        return setDealPrompt({ next: out, team: spot.team, partners: need, draft });
      }
    }
    finish(out, draft);
  }
  const arrange = (next: Placement) => followDeals(next, false);
  const draftPick = (next: Placement) => followDeals(next, true);

  /** The partner's round, chosen in the prompt (Arrange: whoever's there goes back to Undrafted) */
  function chooseDealRound(round: number) {
    if (!dealPrompt) return;
    const [partner, ...rest] = dealPrompt.partners;
    const out = { ...dealPrompt.next };
    const there = Object.keys(out).find((id) => out[id]?.team === dealPrompt.team && out[id]?.round === round);
    if (there) out[there] = null;
    out[partner] = { team: dealPrompt.team, round };
    if (rest.length) return setDealPrompt({ ...dealPrompt, next: out, partners: rest });
    setDealPrompt(null);
    finish(out, dealPrompt.draft);
  }

  function undo() {
    if (!history.length) return;
    setPlacement(history[history.length - 1]);
    setHistory(history.slice(0, -1));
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
  const total = order.length * shape.rounds;
  const full = filled >= total;
  // Once every spot is filled it's Arrange, to swap people around
  const drafting = (mode === "draft" || mode === "auto") && !full;
  const lockedIds = new Set(locked.map((l) => l.playerId));
  const check = (before: Placement, after: Placement) =>
    positionProblem(before, after, (id) => players[id]?.note, limits, shape.rounds, order.map(name));
  // Draft mode: the first open spot in pick order
  const taken = new Set(
    Object.values(placement)
      .filter(Boolean)
      .map((s) => spotKey(s!)),
  );
  const draftSpot = drafting
    ? (Array.from({ length: shape.rounds }, (_, r) => order.map((_, t) => ({ team: t, round: r + 1 })))
        .flat()
        .sort((a, b) => overallPick(fullShape, a) - overallPick(fullShape, b))
        .find((s) => !taken.has(spotKey(s))) ?? null)
    : undefined;
  // Draft mode greys out who the team on the clock can't take, by the real draft's own check
  const orderedSetup = setup ? withOrder(setup, order) : null;
  const slots = orderedSetup ? buildPickOrder(orderedSetup) : [];
  const picksNow = orderedSetup
    ? [
        ...initialLockedPicks(slots),
        ...picksFrom(order, placement, locked).map((p) => ({
          ...p,
          overall: slots.find((s) => s.teamId === p.teamId && s.round === p.round)?.overall ?? 0,
        })),
      ]
    : [];
  const cantTake = (id: string) =>
    !!draftSpot &&
    (orderedSetup
      ? !canTeamTake(orderedSetup, picksNow, order[draftSpot.team], id).ok
      : !!check(placement, movePlayer(placement, id, draftSpot, lockedIds)));
  const tray = sortPlayers(Object.keys(players), players, sort, sortData);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label="Mode"
          className="inline-flex rounded-full border border-neutral-300 p-0.5 text-sm dark:border-neutral-700"
        >
          {(ownTeam && setup ? (["draft", "auto", "arrange"] as const) : (["draft", "arrange"] as const)).map((m) => {
            const on = m === "arrange" ? !drafting : drafting && mode === m;
            const disabled = m !== "arrange" && full;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                title={disabled ? "Every spot is filled: Arrange to swap people" : undefined}
                onClick={() => chooseMode(m)}
                className={`rounded-full px-4 py-1 font-medium ${
                  on ? "bg-emerald-600 text-white" : "text-neutral-600 hover:text-neutral-900 disabled:opacity-40 dark:text-neutral-400"
                }`}
              >
                {m === "draft" ? "Draft" : m === "auto" ? "Auto draft" : "Arrange"}
              </button>
            );
          })}
        </div>
        {/* Share, Clear, Delete and the save status, up top */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Saves itself: no Save button */}
          <span role="status" className="text-sm text-neutral-500">
            {saveState === "error"
              ? "Not saved. It tries again with your next change."
              : changed || saveState === "saving"
                ? "Saving…"
                : saved
                  ? `✓ ${savedMessage}`
                  : ""}
          </span>
          {onShare && saved && <ShareMock onShare={onShare} />}
          <button
            type="button"
            onClick={() => setClearing(true)}
            className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Clear
          </button>
          {onDelete && saved && (
            <button
              type="button"
              disabled={pending}
              onClick={() => setDeleting(true)}
              className="rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <p className="-mt-2 text-sm text-neutral-500">
        {!drafting
          ? "Tap or drag anyone into any spot, or swap people around."
          : mode === "auto"
            ? "You pick for your team. Everyone else is picked automatically by rank."
            : "Tap players in the order you think they will be taken."}{" "}
        Captains and package deals (★ 🔗) stay put. {filled} of {total} spots filled.
      </p>
      {autoFilled.length > 0 && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          Filled in automatically (only one possible pick): {autoFilled.map((id) => players[id]?.name).join(", ")}
        </p>
      )}
      <BoardEditor
        shape={fullShape}
        teams={order.map(name)}
        players={players}
        placement={placement}
        onChange={drafting ? draftPick : arrange}
        // Moves that break a team's position counts snap back
        canMove={check}
        draftSpot={draftSpot}
        trayOrder={tray}
        trayNote={(id) => sortNote(id, sort, sortData)}
        // By position: a column for each position
        trayColumn={sort === "position" ? (id) => players[id]?.note ?? "No position" : undefined}
        trayDisabled={drafting ? cantTake : undefined}
        showUndoToast={false}
        // Undo sits by the Undrafted list, where the tapping happens
        aboveTray={
          <button
            type="button"
            disabled={!history.length}
            onClick={undo}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            ↶ Undo
          </button>
        }
        trayHeader={
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort players"
            className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            {Object.values(players).some((p) => p.note) && <option value="position">By position</option>}
            <option value="first">A–Z (first name)</option>
            <option value="last">A–Z (last name)</option>
            {sortData?.pickHistory && <option value="avg">Average pick</option>}
            {sortData?.pickHistory && <option value="xrank">xRank</option>}
            {sortData?.fields.map((f) => (
              <option key={f.id} value={`field:${f.id}`}>
                {f.name}
              </option>
            ))}
          </select>
        }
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
      {dealPrompt && (
        <DealRoundPrompt
          partner={players[dealPrompt.partners[0]]?.name ?? ""}
          team={order.map(name)[dealPrompt.team]}
          rounds={Array.from({ length: shape.rounds }, (_, r) => r + 1).map((round) => {
            const there = Object.keys(dealPrompt.next).find(
              (id) => dealPrompt.next[id]?.team === dealPrompt.team && dealPrompt.next[id]?.round === round,
            );
            // Draft mode: open rounds only. Arrange: any round not held by a captain, a package deal or the player just moved
            const blocked =
              !!there && (dealPrompt.draft || lockedIds.has(there) || dealGroup(setup!, there).includes(dealPrompt.partners[0]));
            return { round, blocked, bumps: there && !blocked ? players[there]?.name : undefined };
          })}
          onChoose={chooseDealRound}
          onCancel={() => setDealPrompt(null)}
        />
      )}
      {deleting && onDelete && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setDeleting(false)}
        >
          <div
            role="alertdialog"
            aria-label="Delete mock draft"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-bold">Delete this mock draft?</h2>
              <p className="text-sm text-neutral-500">{deleteWarning}</p>
              <p className="text-sm font-semibold text-red-600 dark:text-red-400">This cannot be undone.</p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    setError(null);
                    const r = await onDelete();
                    setDeleting(false);
                    if (r?.error) setError(r.error);
                  })
                }
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {pending ? "Deleting…" : "Delete it"}
              </button>
              <button type="button" onClick={() => setDeleting(false)} className="rounded-lg px-4 py-2 text-sm text-neutral-500">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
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
              <h2 className="text-lg font-bold">Clear this mock draft? Are you sure?</h2>
              <p className="text-sm text-neutral-500">
                Everyone goes back to Undrafted except captains and package deals. Should the captains stay in the spots they&apos;re in?
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  // Undo brings it all back
                  // Auto draft stays on, with the other teams caught up to this captain's first pick
                  const fresh = placementFor(order, [], players, locked);
                  change(mode === "auto" ? othersByRank(fresh) : fresh);
                  setMode(mode === "auto" ? "auto" : "draft");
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
                  setHistory([]);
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

/** Random, or tap teams in a fixed order. Only for this mock: the real draft's order is set when it starts. */
function OrderStep({
  teams,
  onDone,
  startFrom,
}: {
  teams: { id: string; name: string; min?: number | null; max?: number | null }[];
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
            onClick={() => choose("shuffle", () => onDone(randomOrder(teams)))}
            className={`rounded-xl border border-neutral-300 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40${lit("shuffle")}`}
          >
            <span className="block font-semibold">🎲 Random</span>
            <span className="text-sm text-neutral-500">Random order</span>
          </button>
          <button
            type="button"
            onClick={() => choose("fixed", () => setMode("fixed"))}
            className={`rounded-xl border border-neutral-300 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40${lit("fixed")}`}
          >
            <span className="block font-semibold">📌 Fixed</span>
            <span className="text-sm text-neutral-500">Tap teams in the order they pick</span>
          </button>
        </div>
      </div>
    );
  }

  const remaining = teams.filter((t) => !order.includes(t.id));
  // Pick limits, like the real draft's tap-in order: a team is greyed out unless it can take this pick
  // and everyone left can still fit after it (so a team that must pick here is the only choice)
  const next = order.length + 1;
  const fits = (t: (typeof teams)[number]) => {
    if (next < (t.min ?? 1) || next > (t.max ?? teams.length)) return false;
    const rest = remaining.filter((r) => r.id !== t.id);
    if (rest.some((r) => (r.max ?? teams.length) <= next)) return false;
    const ranges = Object.fromEntries(
      rest.map((r) => [r.id, { min: Math.max(1, (r.min ?? 1) - next), max: (r.max ?? teams.length) - next }]),
    );
    return (
      !rest.length ||
      shuffleDraftSlotsWithin(
        rest.map((r) => r.id),
        ranges,
      ) !== null
    );
  };
  const rangeText = (t: (typeof teams)[number]) =>
    t.min || t.max
      ? (t.min ?? 1) === (t.max ?? teams.length)
        ? `Pick #${t.min ?? 1} only`
        : `Picks ${t.min ?? 1}–${t.max ?? teams.length}`
      : "";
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
                disabled={!fits(t)}
                onClick={() => setOrder((o) => [...o, t.id])}
                className="rounded-lg border border-neutral-300 px-4 py-3 text-left font-medium hover:border-emerald-500 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-300 disabled:hover:bg-transparent dark:border-neutral-700 dark:hover:bg-emerald-950/40"
              >
                {t.name}
                {rangeText(t) && <span className="block text-xs font-normal text-neutral-500">{rangeText(t)}</span>}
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

/** "Which round for Sam?": a package-deal partner's round, like the real draft asks an admin */
function DealRoundPrompt({
  partner,
  team,
  rounds,
  onChoose,
  onCancel,
}: {
  partner: string;
  team: string;
  rounds: { round: number; blocked: boolean; bumps?: string }[];
  onChoose: (round: number) => void;
  onCancel: () => void;
}) {
  const open = rounds.filter((r) => !r.blocked);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-label={`Round for ${partner}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900"
      >
        <div className="space-y-1">
          <h2 className="font-semibold">Which round for {partner}?</h2>
          <p className="text-sm text-neutral-500">
            {partner} is in a package deal, so they join {team} too.
          </p>
        </div>
        {open.length ? (
          // Rows split evenly (never one round alone on a line)
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${Math.ceil(open.length / Math.ceil(open.length / 4))}, minmax(0, 1fr))` }}
          >
            {open.map((r) => (
              <button
                key={r.round}
                type="button"
                onClick={() => onChoose(r.round)}
                title={r.bumps ? `${r.bumps} goes back to Undrafted` : undefined}
                className="rounded-lg border border-neutral-300 px-2 py-2 text-sm font-medium hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40"
              >
                Round {r.round}
                {r.bumps && <span className="block truncate text-[11px] font-normal text-neutral-500">swap out {r.bumps}</span>}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-red-600 dark:text-red-400">
            {team} has no open round for {partner}.
          </p>
        )}
        <div className="flex justify-end">
          <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/** Share: a read-only link (the phone's share sheet; copied on a computer) */
function ShareMock({ onShare }: { onShare: () => Promise<{ link?: string; error?: string }> }) {
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await onShare();
            if (!r.link) return setNote(r.error ?? "Couldn't make a link.");
            if (navigator.share) {
              try {
                await navigator.share({ title: "My mock draft", url: r.link });
                return;
              } catch (e) {
                if ((e as Error).name === "AbortError") return;
              }
            }
            try {
              await navigator.clipboard.writeText(r.link);
              setNote("Link copied ✓");
              setTimeout(() => setNote(null), 2500);
            } catch {
              window.prompt("Copy this link:", r.link);
            }
          })
        }
        title="A read-only link anyone can open"
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        Share ⤴
      </button>
      {note && <span className="text-xs text-neutral-500">{note}</span>}
    </span>
  );
}
