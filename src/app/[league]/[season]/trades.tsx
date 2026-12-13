"use client";

import { useEffect, useState, useTransition } from "react";
import type { BoardData, TradeView } from "@/lib/board-data";
import { cancelTrade, proposeTrade, respondToTrade, reviewTrade } from "./actions";

/** Who's on each team now (board picks, then trades). */
export function currentTeams(data: BoardData): Map<string, string> {
  const teamOf = new Map<string, string>();
  for (const c of data.board?.grid.flat() ?? []) if (c.playerId) teamOf.set(c.playerId, c.teamId);
  for (const [pid, tid] of Object.entries(data.currentTeam)) teamOf.set(pid, tid);
  return teamOf;
}

/** Captains and package deals can't be traded. */
function lockedPlayers(data: BoardData): Set<string> {
  return new Set((data.board?.grid.flat() ?? []).filter((c) => c.marker && c.playerId).map((c) => c.playerId!));
}

const names = (data: BoardData, ids: string[]) => ids.map((id) => data.players[id]?.name ?? "?").join(", ");
const teamName = (data: BoardData, id: string) => data.teams.find((t) => t.id === id)?.name ?? "?";

const STATUS: Record<TradeView["status"], [string, string]> = {
  proposed: ["Waiting for the other captain", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  accepted: ["Waiting for a league admin", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  approved: ["Done", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  rejected: ["Declined", "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"],
  cancelled: ["Cancelled", "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"],
};

/** "Ballers give Lia Chu · Netkickers give Jo Kim" with its status and the buttons this viewer can use. */
function TradeCard({ data, trade, children }: { data: BoardData; trade: TradeView; children?: React.ReactNode }) {
  const [label, cls] = STATUS[trade.status];
  return (
    <li className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {teamName(data, trade.fromTeamId)} ⇄ {teamName(data, trade.toTeamId)}
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>
      </div>
      <p className="text-neutral-600 dark:text-neutral-300">
        <span className="font-medium">{teamName(data, trade.fromTeamId)}</span> give {names(data, trade.give)}
        <br />
        <span className="font-medium">{teamName(data, trade.toTeamId)}</span> give {names(data, trade.receive)}
      </p>
      {children}
    </li>
  );
}

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });
  return { pending, error, run };
}

/** On the captain's Summary: the Trade button, the propose form, and their trades. */
export function CaptainTrades({ data, teamId }: { data: BoardData; teamId: string }) {
  const [composing, setComposing] = useState(false);
  const allFull = data.season.status === "complete";
  const mine = (data.trades ?? []).filter((t) => t.fromTeamId === teamId || t.toTeamId === teamId);
  const open = mine.filter((t) => t.status === "proposed" || t.status === "accepted");
  // Trades someone took back are just noise afterwards
  const closed = mine.filter((t) => !open.includes(t) && t.status !== "cancelled").slice(0, 5);
  const { pending, error, run } = useAction();

  return (
    <div className="space-y-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
      <div className="space-y-1">
        <button
          type="button"
          disabled={!allFull}
          onClick={() => setComposing(true)}
          title={allFull ? undefined : "Trades open once every team is full"}
          className="w-full rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          ⇄ Trade
        </button>
        <p className="text-xs text-neutral-500">
          {allFull
            ? data.season.tradeApproval === "captain"
              ? "Propose a trade with another captain. It goes through when they accept."
              : "Propose a trade with another captain. A league admin approves it before the draft is locked."
            : "Trades open once every team is full."}
        </p>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {open.length + closed.length > 0 && (
        <ul className="space-y-2">
          {[...open, ...closed].map((t) => (
            <TradeCard key={t.id} data={data} trade={t}>
              {t.status === "proposed" && t.toTeamId === teamId && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => respondToTrade(data.league.slug, data.season.slug, t.id, true))}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => respondToTrade(data.league.slug, data.season.slug, t.id, false))}
                    className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                  >
                    Decline
                  </button>
                </div>
              )}
              {(t.status === "proposed" || t.status === "accepted") && t.fromTeamId === teamId && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => confirm("Cancel this trade?") && run(() => cancelTrade(data.league.slug, data.season.slug, t.id))}
                  className="text-sm text-neutral-500 hover:underline"
                >
                  Cancel trade
                </button>
              )}
            </TradeCard>
          ))}
        </ul>
      )}
      {composing && <TradeComposer data={data} fromTeamId={teamId} onClose={() => setComposing(false)} />}
    </div>
  );
}

/** Pick a team, the players you give, and the same number you get back. */
function TradeComposer({ data, fromTeamId, onClose }: { data: BoardData; fromTeamId: string; onClose: () => void }) {
  const others = data.teams.filter((t) => t.id !== fromTeamId);
  const [toTeamId, setToTeamId] = useState(others[0]?.id ?? "");
  const [give, setGive] = useState<string[]>([]);
  const [receive, setReceive] = useState<string[]>([]);
  const { pending, error, run } = useAction();
  const teamOf = currentTeams(data);
  const locked = lockedPlayers(data);
  const roster = (teamId: string) =>
    [...teamOf]
      .filter(([, t]) => t === teamId)
      .map(([id]) => id)
      .sort((a, b) => (data.players[a]?.sortKey ?? "").localeCompare(data.players[b]?.sortKey ?? ""));
  const position = (id: string) => data.positions.find((p) => p.id === data.players[id]?.positionId);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const side = (title: string, teamId: string, chosen: string[], set: (v: string[]) => void) => (
    <fieldset className="min-w-0 flex-1 space-y-1">
      <legend className="pb-1 text-sm font-semibold">{title}</legend>
      {roster(teamId).map((id) => {
        const pos = position(id);
        const isLocked = locked.has(id);
        return (
          <label
            key={id}
            className={`flex items-center gap-2 rounded-md px-2 py-1 text-sm ${isLocked ? "opacity-40" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"}`}
          >
            <input
              type="checkbox"
              disabled={isLocked}
              checked={chosen.includes(id)}
              onChange={() => toggle(chosen, set, id)}
              className="h-4 w-4 accent-emerald-600"
            />
            {pos && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: pos.color }} aria-hidden />}
            <span className="min-w-0 truncate">{data.players[id]?.name}</span>
            {isLocked && <span className="ml-auto text-xs text-neutral-500">can&apos;t trade</span>}
          </label>
        );
      })}
    </fieldset>
  );

  const ok = give.length > 0 && give.length === receive.length;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Propose a trade"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        <h2 className="text-lg font-bold">Propose a trade</h2>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Trade with</span>
          <select
            value={toTeamId}
            onChange={(e) => {
              setToTeamId(e.target.value);
              setReceive([]);
            }}
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900"
          >
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-4 sm:flex-row">
          {side("You give", fromTeamId, give, setGive)}
          {side(`You get from ${teamName(data, toTeamId)}`, toTeamId, receive, setReceive)}
        </div>
        <p className={`text-sm ${ok || (!give.length && !receive.length) ? "text-neutral-500" : "text-amber-700 dark:text-amber-400"}`}>
          {give.length} for {receive.length}
          {give.length !== receive.length && " · both sides need the same number of players"}. Teams still have to meet their position
          counts.
        </p>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            Cancel
          </button>
          <button
            type="button"
            disabled={!ok || pending}
            onClick={() => run(() => proposeTrade(data.league.slug, data.season.slug, fromTeamId, toTeamId, give, receive), onClose)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "Sending…" : "Send trade"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Admins: open trades, with Approve/Reject for the ones both captains agreed to. */
export function AdminTrades({ data }: { data: BoardData }) {
  const open = (data.trades ?? []).filter((t) => t.status === "proposed" || t.status === "accepted");
  const { pending, error, run } = useAction();
  if (!open.length) return null;
  const waiting = open.filter((t) => t.status === "accepted").length;
  // "Did Joe agree?": the captain of the team the trade was offered to
  const captainOf = (teamId: string) => {
    const id = data.teams.find((x) => x.id === teamId)?.captainId;
    return (id && data.players[id]?.firstName) || "the other captain";
  };
  return (
    <section className="space-y-2 rounded-xl border border-sky-300 p-4 dark:border-sky-800">
      <h2 className="flex items-center gap-2 font-semibold">
        Trades
        {waiting > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{waiting} to approve</span>}
      </h2>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <ul className="space-y-2">
        {open.map((t) => (
          <TradeCard key={t.id} data={data} trade={t}>
            <div className="flex flex-wrap items-center gap-2">
              {t.status === "proposed" && (
                <span className="w-full text-xs text-neutral-500">The other captain hasn&apos;t answered yet.</span>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  confirm(
                    t.status === "proposed"
                      ? `Are you sure? Did ${captainOf(t.toTeamId)} agree to this trade?`
                      : "Are you sure you want to approve this trade?",
                  ) && run(() => reviewTrade(data.league.slug, data.season.slug, t.id, true))
                }
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  confirm("Are you sure you want to deny this trade?") &&
                  run(() => reviewTrade(data.league.slug, data.season.slug, t.id, false))
                }
                className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                Deny
              </button>
            </div>
          </TradeCard>
        ))}
      </ul>
    </section>
  );
}
