"use client";

import { useState, useTransition } from "react";
import type { BoardData } from "@/lib/board-data";
import { placeDealPartners, undoLastPick } from "./actions";

/** "A", "A and B", "A, B and C" */
function andList(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * A drafted player's package-deal partners are waiting to be placed. Everyone sees a
 * pop-up that freezes the board; admins pick the round for each partner in theirs.
 */
export function PendingDeal({ data }: { data: BoardData }) {
  const deal = data.pendingDeal;
  if (!deal) return null;
  const names = andList(deal.partners.map((p) => p.name));
  const said = `${deal.teamName} drafted ${deal.player}, who is packaged with ${names}.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-deal-title"
    >
      <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="pending-deal-title" className="text-lg font-bold">
          Draft paused
        </h2>
        <p className="text-sm">{said}</p>
        {data.viewer.isAdmin ? (
          <PlaceForm data={data} />
        ) : (
          <p className="text-sm text-neutral-500">
            Waiting for the admin to place {deal.partners.length === 1 ? deal.partners[0].name : "them"}.
          </p>
        )}
      </div>
    </div>
  );
}

function PlaceForm({ data }: { data: BoardData }) {
  const deal = data.pendingDeal!;
  const { league, season } = data;
  const [rounds, setRounds] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ready = deal.partners.every((p) => rounds[p.id]);

  const place = () =>
    start(async () => {
      setError("");
      const result = await placeDealPartners(league.slug, season.slug, rounds);
      if (result.error) setError(result.error);
    });
  const undo = () => {
    if (!confirm(`Undo ${deal.player}'s pick? The draft goes back to that pick.`)) return;
    start(async () => {
      setError("");
      const result = await undoLastPick(league.slug, season.slug);
      if (result.error) setError(result.error);
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-500">
        Pick which of {deal.teamName}&apos;s open rounds {deal.partners.length === 1 ? "they fill" : "each one fills"}. The draft carries on
        after that.
      </p>
      {deal.partners.map((p) => (
        <label key={p.id} className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{p.name}</span>
          <select
            value={rounds[p.id] ?? ""}
            onChange={(e) => setRounds((r) => ({ ...r, [p.id]: Number(e.target.value) }))}
            disabled={pending}
            className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-950"
          >
            <option value="">Round…</option>
            {deal.openRounds.map((n) => (
              <option key={n} value={n} disabled={Object.entries(rounds).some(([id, r]) => id !== p.id && r === n)}>
                Round {n}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button type="button" onClick={undo} disabled={pending} className="text-sm text-neutral-500 hover:underline disabled:opacity-50">
          Undo {deal.player}&apos;s pick
        </button>
        <button
          type="button"
          onClick={place}
          disabled={!ready || pending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {pending ? "Placing…" : deal.partners.length === 1 ? `Place ${deal.partners[0].name}` : "Place them"}
        </button>
      </div>
    </div>
  );
}
