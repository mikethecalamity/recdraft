"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { startDraft } from "../../season-actions";
import { shuffleDraftSlotsWithin } from "@/lib/draft/order";

/** Tap teams in draft order (1st pick first), then start the draft with that order. */
export function OrderPicker({
  leagueSlug,
  seasonSlug,
  seasonName,
  teams,
  initialOrder,
  restarting,
}: {
  leagueSlug: string;
  seasonSlug: string;
  seasonName: string;
  /** min/max: the picks this team is allowed in the order (null = any) */
  teams: { id: string; name: string; min?: number | null; max?: number | null }[];
  /** Current order when changing it before the first pick */
  initialOrder: string[];
  restarting: boolean;
}) {
  const router = useRouter();
  const [order, setOrder] = useState<string[]>(initialOrder);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Next keeps visited pages alive in the background; whenever this page is
  // shown again, start from the saved order (empty after a cancel), not old taps.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resetting on re-show is the point
    setOrder(initialOrder);
    setError(null);
  }, [initialOrder]);

  const name = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const remaining = teams.filter((t) => !order.includes(t.id));
  const next = order.length + 1;
  const inRange = (t: { min?: number | null; max?: number | null }) => next >= (t.min ?? 1) && next <= (t.max ?? teams.length);
  // Taking this team now must still leave a way to fit everyone else into the picks after it
  const fits = (t: (typeof teams)[number]) => {
    if (!inRange(t)) return false;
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
  const rangeText = (t: { min?: number | null; max?: number | null }) =>
    t.min || t.max
      ? (t.min ?? 1) === (t.max ?? teams.length)
        ? `Pick #${t.min ?? 1} only`
        : `Picks ${t.min ?? 1}–${t.max ?? teams.length}`
      : null;
  const done = remaining.length === 0;

  function go() {
    if (!confirm(restarting ? "Use this draft order?" : `Start the ${seasonName} draft with this order?`)) return;
    start(async () => {
      setError(null);
      const result = await startDraft(leagueSlug, seasonSlug, order);
      if (result.error) setError(result.error);
      else router.push(`/${leagueSlug}/admin/seasons/${seasonSlug}`);
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-sm font-medium text-neutral-500">Draft order</h2>
        {order.length ? (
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
        ) : (
          <p className="text-sm text-neutral-500">Tap the team with the first pick, then the second, and so on.</p>
        )}
      </section>

      {!done && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-neutral-500">Pick #{order.length + 1}: tap a team</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {remaining.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOrder((o) => [...o, t.id])}
                disabled={!fits(t)}
                title={fits(t) ? undefined : `${t.name} can't have pick #${next}`}
                className="rounded-lg border border-neutral-300 px-4 py-3 text-left font-medium hover:border-emerald-500 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-300 disabled:hover:bg-transparent dark:border-neutral-700 dark:hover:bg-emerald-950/40"
              >
                {t.name}
                {rangeText(t) && <span className="block text-xs font-normal text-neutral-500">{rangeText(t)}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setOrder([])}
          disabled={!order.length}
          className="rounded-lg px-3 py-2 text-sm text-neutral-500 hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800"
        >
          Start over
        </button>
        <button
          type="button"
          onClick={go}
          disabled={!done || pending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {pending ? "Starting…" : restarting ? "Save order" : "Start Draft"}
        </button>
      </div>
    </div>
  );
}
