"use client";

import { Icon } from "@/components/icon";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { RangeSlider } from "@/components/range-slider";
import { Tip } from "@/components/tip";
import { computeAnalytics, type AnalyticsInput } from "@/lib/analytics";
import { PlayerTrend } from "./player-trend";
import { AnalyticsView } from "./view";

/** AnalyticsInput without its functions, so it can come from the server */
export type AnalyticsData = Omit<AnalyticsInput, "playerName" | "sortKey" | "seasons"> & {
  /** Drafted seasons, oldest first */
  seasons: { id: string; name: string; slug: string }[];
  names: Record<string, string>;
  keys: Record<string, string>;
  /** Active players (the trend chart starts on the first of them, A–Z) */
  active: string[];
};

/**
 * The analytics for a range of seasons: a slider (a dot per season) picks the range and every
 * number is worked out again for it, right away. The range goes in the address (?from=&to=).
 */
export function AnalyticsExplorer({ data }: { data: AnalyticsData }) {
  const params = useSearchParams();
  const last = data.seasons.length - 1;
  const indexOf = (slug: string | null, fallback: number) => {
    const i = data.seasons.findIndex((s) => s.slug === slug);
    return i < 0 ? fallback : i;
  };
  const [range, setRange] = useState<[number, number]>(() => {
    const a = indexOf(params.get("from"), 0);
    const b = indexOf(params.get("to"), last);
    return a <= b ? [a, b] : [0, last];
  });
  const [lo, hi] = range;

  const inRange = useMemo(() => {
    const ids = new Set(data.seasons.slice(lo, hi + 1).map((s) => s.id));
    return {
      seasons: data.seasons.filter((s) => ids.has(s.id)),
      history: data.history.filter((h) => ids.has(h.seasonId)),
      teams: data.teams.filter((t) => ids.has(t.seasonId)),
    };
  }, [data, lo, hi]);
  // Each player's first season in the league ever (not just in range): a hollow ring on Player trends
  const debut = useMemo(() => {
    const order = new Map(data.seasons.map((s, i) => [s.id, i]));
    const first: Record<string, string> = {};
    for (const h of data.history) {
      const cur = first[h.playerId];
      if (order.has(h.seasonId) && (cur === undefined || order.get(h.seasonId)! < order.get(cur)!)) first[h.playerId] = h.seasonId;
    }
    return first;
  }, [data]);
  const champions = useMemo(() => new Set(data.teams.filter((t) => t.champion).map((t) => `${t.seasonId}:${t.name}`)), [data]);
  const stats = useMemo(() => {
    return computeAnalytics({
      ...data,
      ...inRange,
      playerName: (id) => data.names[id] ?? "Unknown player",
      sortKey: (id) => data.keys[id] ?? id,
    });
  }, [data, inRange]);

  // Into the address once a drag ends, so a shared link opens on the same range
  const commit = ([a, b]: [number, number]) => {
    const url = new URL(window.location.href);
    if (a === 0) url.searchParams.delete("from");
    else url.searchParams.set("from", data.seasons[a].slug);
    if (b === last) url.searchParams.delete("to");
    else url.searchParams.set("to", data.seasons[b].slug);
    window.history.replaceState(null, "", url);
  };

  const all = lo === 0 && hi === last;
  const { totals } = stats;
  return (
    <>
      {data.seasons.length > 1 && (
        <section className="space-y-1 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-neutral-500">
              Seasons{" "}
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {all ? "All seasons" : lo === hi ? data.seasons[lo].name : `${data.seasons[lo].name} – ${data.seasons[hi].name}`}
              </span>
            </span>
            {!all && (
              <button
                type="button"
                onClick={() => {
                  setRange([0, last]);
                  commit([0, last]);
                }}
                className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                All seasons
              </button>
            )}
          </div>
          <RangeSlider
            label="Seasons"
            min={0}
            max={last}
            value={range}
            onChange={setRange}
            onCommit={commit}
            tickLabel={(i) => data.seasons[i].name}
          />
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Total label="Seasons drafted" value={totals.seasons} tip={stats.totalsTips.seasons} />
        <Total label="Players" value={totals.players} />
        <Total label="Picks made" value={totals.picks} />
        <Total label="Champions crowned" value={totals.champions} tip={stats.totalsTips.champions} />
      </section>

      <AnalyticsView
        stats={stats}
        afterRounds={
          <section className="space-y-3">
            <h2 className="text-xl font-bold">Player trends</h2>
            <p className="-mt-2 text-xs text-neutral-500">
              Where a player went each season. Higher means picked earlier. ★ captain, <Icon name="link" /> package deal, a hollow ring (or
              ☆) their first season, and a trophy for a title.
            </p>
            <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
              <PlayerTrend
                seasons={inRange.seasons}
                history={inRange.history}
                names={data.names}
                keys={data.keys}
                active={data.active}
                links={data.links}
                debut={debut}
                champions={champions}
              />
            </div>
          </section>
        }
      />
    </>
  );
}

function Total({ label, value, tip }: { label: string; value: number; tip?: string[] }) {
  return (
    <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <p className="text-3xl font-extrabold tabular-nums">
        <Tip lines={tip} align="left">
          {value}
        </Tip>
      </p>
      <p className="text-sm text-neutral-500">{label}</p>
    </div>
  );
}
