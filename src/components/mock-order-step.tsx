"use client";

import { Icon } from "@/components/icon";
import { useState } from "react";
import { shuffleDraftSlotsWithin } from "@/lib/draft";
import { randomOrder } from "@/lib/mock-editor-logic";

/** Random, or tap teams in a fixed order. Only for this mock: the real draft's order is set when it starts. */
export function OrderStep({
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
              <span className="block font-semibold">
                <Icon name="template" /> {startFrom.label}
              </span>
              <span className="text-sm text-neutral-500">Same order and picks, then change whatever you like</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => choose("shuffle", () => onDone(randomOrder(teams)))}
            className={`rounded-xl border border-neutral-300 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40${lit("shuffle")}`}
          >
            <span className="block font-semibold">
              <Icon name="random" /> Random
            </span>
            <span className="text-sm text-neutral-500">Random order</span>
          </button>
          <button
            type="button"
            onClick={() => choose("fixed", () => setMode("fixed"))}
            className={`rounded-xl border border-neutral-300 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40${lit("fixed")}`}
          >
            <span className="block font-semibold">
              <Icon name="pin" /> Fixed
            </span>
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
