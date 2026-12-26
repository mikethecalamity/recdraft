"use client";

import { Icon } from "@/components/icon";
import { useMemo } from "react";
import type { BoardData } from "@/lib/board-data";
import type { MyList } from "./captain";
import { comparePlayers, defaultSort, expectedSpots, sortChoices, useRememberedSort, type PlayerSort } from "./player-order";
import { dealTitle, statsOf } from "./board-logic";
import type { PickContext } from "./board-shared";

/**
 * Under the board on wide screens (laptops, TVs): who's still available, a
 * column per position. Phones use the Players tab instead.
 */
export function UndraftedStrip({
  data,
  onOpen,
  pick,
  myList,
}: {
  data: BoardData;
  onOpen: (id: string) => void;
  pick: PickContext;
  myList: MyList | null;
}) {
  // Captains and admins choose the order within each column (remembered on this device); captains can put their queue first
  const chooser = data.viewer.isAdmin || data.viewer.captainOf.length > 0;
  const choices = sortChoices(data, { position: false, queue: !!myList });
  const [sort, chooseSort] = useRememberedSort(
    `recdraft:strip-sort:${data.league.slug}`,
    defaultSort(data, false),
    choices.map((c) => c.value),
  );
  const expected = useMemo(() => expectedSpots(data, (p) => statsOf(p)?.average.overall), [data]);
  const queueRank = (id: string) => myList?.rank(id) ?? null;
  const list = data.available
    .map((id) => data.players[id])
    .filter(Boolean)
    .sort(chooser ? comparePlayers(data, sort, expected, queueRank) : () => 0);
  // Before the draft: captains and package deals, with the round they're locked into
  const lockedIn = new Map(data.locked.map((l) => [l.playerId, l]));
  const groups = data.positions.length
    ? [
        ...data.positions.map((p) => ({ key: p.id, name: p.name, color: p.color, list: list.filter((x) => x.positionId === p.id) })),
        { key: "none", name: "No position", color: "", list: list.filter((x) => !x.positionId) },
      ].filter((g) => g.list.length || g.key !== "none")
    : [{ key: "all", name: "", color: "", list }];

  return (
    <section className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          Undrafted <span className="font-normal text-neutral-500">({list.length})</span>
        </h2>
        {chooser && list.length > 0 && (
          <select
            value={sort}
            onChange={(e) => chooseSort(e.target.value as PlayerSort)}
            aria-label="Sort undrafted players"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-neutral-500">Everyone&apos;s been drafted.</p>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
          {groups.map((g) => (
            // Each position gets room in proportion to how many players it has left
            <div
              key={g.key}
              className="min-w-40 space-y-1.5 sm:[flex:var(--grow)_1_0]"
              style={{ "--grow": Math.max(g.list.length, 4) } as React.CSSProperties}
            >
              {g.name && (
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {g.color && <span className="h-3 w-3 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />}
                  {g.name} <span className="font-normal text-neutral-500">({g.list.length})</span>
                </h3>
              )}
              <ul className="columns-[10rem] gap-x-2 text-sm">
                {g.list.map((p) => (
                  <li key={p.id} className="break-inside-avoid">
                    <button
                      type="button"
                      onClick={() => onOpen(p.id)}
                      className={`mb-1 block w-full truncate rounded px-2 py-1 text-left hover:brightness-110 ${
                        pick.canPick && !pick.pickable.has(p.id) ? "opacity-35" : ""
                      }`}
                      style={g.color ? { backgroundColor: `${g.color}1f`, borderLeft: `3px solid ${g.color}` } : undefined}
                    >
                      {/* Sorted by My queue: their spot in it */}
                      {sort === "queue" && chooser && queueRank(p.id) && (
                        <span className="float-right pl-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          #{queueRank(p.id)}
                        </span>
                      )}
                      {lockedIn.has(p.id) ? (
                        <span className="flex items-center gap-1">
                          <span className="truncate">{p.name}</span>
                          {lockedIn.get(p.id)!.marker === "captain" ? (
                            <span className="text-amber-500" title="Captain">
                              ★
                            </span>
                          ) : (
                            <span className="text-xs" title={dealTitle(data, lockedIn.get(p.id)!.teamId)}>
                              <Icon name="link" label={dealTitle(data, lockedIn.get(p.id)!.teamId)} />
                            </span>
                          )}
                          <span className="ml-auto shrink-0 pl-1 text-xs text-neutral-500">(Round {lockedIn.get(p.id)!.round})</span>
                        </span>
                      ) : p.partner ? (
                        // Paired with other regular players: drafting one brings the rest
                        <span className="flex items-center gap-1">
                          <span className="truncate">{p.name}</span>
                          <span className="text-xs" title={`Package deal with ${p.partner}`}>
                            <Icon name="link" label={`Package deal with ${p.partner}`} />
                          </span>
                        </span>
                      ) : (
                        p.name
                      )}
                    </button>
                  </li>
                ))}
                {g.list.length === 0 && <li className="text-sm text-neutral-500">All drafted</li>}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
