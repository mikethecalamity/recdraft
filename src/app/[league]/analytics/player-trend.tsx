"use client";

import { Icon } from "@/components/icon";
import { useMemo, useState } from "react";
import { PickerSheet } from "@/components/picker-sheet";
import { Tip } from "@/components/tip";
import { Trophy } from "@/components/trophy";
import type { HistoryRow } from "@/lib/analytics";

/**
 * One player's draft spot over the seasons in range: pick a player, then Round or Pick #.
 * Earlier picks sit higher. Tap or hover a dot: "2024 Spring - R2 (#15)". ★ captain, 🔗 package deal, a hollow
 * ring (☆ for a captain) their first season, and a small trophy over seasons they won.
 */
export function PlayerTrend({
  seasons,
  history,
  names,
  keys,
  active,
  links = [],
  debut = {},
  champions = new Set(),
}: {
  /** Winning teams as "seasonId:team name" (a small trophy over the dot) */
  champions?: Set<string>;
  /** Each player's first season in the league (hollow ring) */
  debut?: Record<string, string>;
  seasons: { id: string; name: string }[];
  /** Package deals (🔗) */
  links?: { seasonId: string; a: string; b: string }[];
  history: HistoryRow[];
  names: Record<string, string>;
  keys: Record<string, string>;
  active: string[];
}) {
  // Everyone drafted in these seasons, in the league's name order
  const options = useMemo(
    () =>
      [...new Set(history.map((h) => h.playerId))]
        .filter((id) => names[id])
        .sort((a, b) => (keys[a] ?? "").localeCompare(keys[b] ?? ""))
        .map((id) => ({ id, name: names[id] })),
    [history, names, keys],
  );
  const activeSet = useMemo(() => new Set(active), [active]);
  const inDeal = useMemo(() => new Set(links.flatMap((l) => [`${l.seasonId}:${l.a}`, `${l.seasonId}:${l.b}`])), [links]);
  const deal = (h: HistoryRow) => !h.isCaptain && inDeal.has(`${h.seasonId}:${h.playerId}`);
  const first = (h: HistoryRow) => debut[h.playerId] === h.seasonId;
  const won = (h: HistoryRow) => !!h.teamName && champions.has(`${h.seasonId}:${h.teamName}`);
  const [chosen, setChosen] = useState<string | null>(null);
  // First active player A–Z, unless someone's been picked (and is still in range)
  const player = chosen && options.some((o) => o.id === chosen) ? chosen : (options.find((o) => activeSet.has(o.id)) ?? options[0])?.id;
  const [by, setBy] = useState<"round" | "pick">("round");

  const rows = history.filter((h) => h.playerId === player && (by === "round" ? h.round : h.overall));
  const valueOf = (h: HistoryRow) => (by === "round" ? h.round! : h.overall!);
  const top = by === "round" ? Math.max(1, ...history.map((h) => h.round ?? 0)) : Math.max(1, ...history.map((h) => h.overall ?? 0));
  const col = new Map(seasons.map((s, i) => [s.id, i]));
  const x = (i: number) => (seasons.length === 1 ? 50 : 4 + (92 * i) / (seasons.length - 1));
  // 1 at the top
  const y = (v: number) => (top === 1 ? 50 : 6 + (88 * (v - 1)) / (top - 1));
  const points = rows
    .filter((h) => col.has(h.seasonId))
    .map((h) => ({ h, i: col.get(h.seasonId)!, v: valueOf(h) }))
    .sort((a, b) => a.i - b.i);
  // Solid between back-to-back seasons; seasons off are bridged by a quieter dashed line
  const segments = points.slice(1).map((p, k) => ({ a: points[k], b: p, gap: p.i - points[k].i - 1 }));
  const gapBefore = new Map(segments.filter((g) => g.gap > 0).map((g) => [g.b.i, g.gap]));
  const ticks = [...new Set([1, Math.round((top + 1) / 2), top])];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <PickerSheet
          value={player ?? ""}
          options={options}
          onChange={setChosen}
          placeholder="Pick a player"
          title="Player"
          ariaLabel="Player"
          className="min-w-0 flex-1 sm:max-w-xs"
        />
        <div
          className="inline-flex rounded-full border border-neutral-300 p-0.5 dark:border-neutral-700"
          role="radiogroup"
          aria-label="Show"
        >
          {(
            [
              ["round", "Round"],
              ["pick", "Pick #"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={by === v}
              onClick={() => setBy(v)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                by === v
                  ? "bg-emerald-600 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {points.length ? (
        <div className="flex gap-2">
          {/* Y axis: earlier picks at the top */}
          <div className="relative h-56 w-10 shrink-0 text-right text-[11px] text-neutral-500">
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(t)}%` }}>
                {by === "round" ? `R${t}` : `#${t}`}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-56">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                {ticks.map((t) => (
                  <line
                    key={t}
                    x1={0}
                    x2={100}
                    y1={y(t)}
                    y2={y(t)}
                    className="stroke-neutral-200 dark:stroke-neutral-800"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {segments.map(({ a, b, gap }) => (
                  <line
                    key={`${a.i}-${b.i}`}
                    x1={x(a.i)}
                    y1={y(a.v)}
                    x2={x(b.i)}
                    y2={y(b.v)}
                    className={gap ? "stroke-neutral-400 dark:stroke-neutral-500" : "stroke-emerald-600"}
                    strokeWidth={gap ? 1.5 : 2.5}
                    strokeDasharray={gap ? "4 4" : undefined}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
              {points.map((p) => (
                <span key={p.i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(p.i)}%`, top: `${y(p.v)}%` }}>
                  <Tip
                    align={p.i > seasons.length / 2 ? "right" : "left"}
                    lines={[
                      `${seasons[p.i].name} - R${p.h.round ?? "?"}${p.h.overall ? ` (#${p.h.overall})` : ""}${p.h.isCaptain ? " · captain" : deal(p.h) ? " · package deal" : ""}${first(p.h) ? " · first season" : ""}${won(p.h) ? " · 🏆" : ""}`,
                      ...(gapBefore.has(p.i)
                        ? [`(back after ${gapBefore.get(p.i)} season${gapBefore.get(p.i) === 1 ? "" : "s"} off)`]
                        : []),
                    ]}
                  >
                    {/* ★ captain, 🔗 package deal, else a dot (a hollow ring / ☆ for their first season); a small trophy above for a title */}
                    <span className="relative block">
                      {won(p.h) && <Trophy className="absolute -top-3.5 left-1/2 -translate-x-1/2 text-[13px]" />}
                      {p.h.isCaptain ? (
                        <span className="block text-lg leading-none text-amber-500 drop-shadow">{first(p.h) ? "☆" : "★"}</span>
                      ) : deal(p.h) ? (
                        <span className="block text-base leading-none drop-shadow">
                          <Icon name="link" label="Package deal" />
                        </span>
                      ) : (
                        <span
                          className={`block h-3.5 w-3.5 rounded-full shadow ${
                            first(p.h)
                              ? "border-[3px] border-emerald-600 bg-white dark:bg-neutral-950"
                              : "border-2 border-white bg-emerald-600 dark:border-neutral-900"
                          }`}
                        />
                      )}
                    </span>
                  </Tip>
                </span>
              ))}
            </div>
            {/* X axis: the seasons in range (first and last named when there are many) */}
            <div className="relative mt-1 h-4 text-[11px] text-neutral-500">
              {seasons.map((s, i) =>
                seasons.length <= 6 || i === 0 || i === seasons.length - 1 ? (
                  <span
                    key={s.id}
                    className={`absolute whitespace-nowrap ${i === 0 ? "" : i === seasons.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
                    style={{ left: `${i === 0 ? 0 : i === seasons.length - 1 ? 100 : x(i)}%` }}
                  >
                    {s.name}
                  </span>
                ) : null,
              )}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-neutral-400">No picks for them in these seasons.</p>
      )}
    </div>
  );
}
