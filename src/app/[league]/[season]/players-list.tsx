"use client";

import { Icon } from "@/components/icon";
import { Fragment, useState } from "react";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { ListToggle, type MyList } from "./captain";
import { comparePlayers, defaultSort, expectedSpots, sortChoices, useLikely, useRememberedSort } from "./player-order";
import { dealTitle, statsOf } from "./board-logic";
import { Avatar, type ColorOf, type PickContext } from "./board-shared";

/**
 * Every player in the season, split into Undrafted and Drafted, each grouped
 * by position. Captains and package-deal players count as drafted from the start.
 */
export function Players({
  data,
  colorOf,
  onOpen,
  pick,
  myList,
}: {
  data: BoardData;
  colorOf: ColorOf;
  onOpen: (id: string) => void;
  pick: PickContext;
  myList: MyList | null;
}) {
  const [position, setPosition] = useState("");
  const [query, setQuery] = useState("");
  // Remembered on this device (per league), so switching to Board or Teams and back keeps it
  const choices = sortChoices(data, { position: true, queue: false });
  const [sort, chooseSort] = useRememberedSort(
    `recdraft:players-sort:${data.league.slug}`,
    defaultSort(data, true),
    choices.map((c) => c.value),
  );
  const sortField = sort.startsWith("field:") ? data.fields.find((f) => f.id === sort.slice(6)) : undefined;
  // Custom "choice" fields: filter by value (field name → chosen value)
  const [fieldFilter, setFieldFilter] = useState<Record<string, string>>({});
  const q = query.trim().toLowerCase();
  const choiceFields = data.fields.filter((f) => f.type === "choice" && f.options.length);
  const canList = !!myList && data.season.status !== "locked" && !data.season.archived;
  // Only players the captain's team can still take (position counts) can go on the list
  const eligible = new Set(myList ? (data.captain?.eligible[myList.teamId] ?? []) : []);
  const canAdd = (id: string) => eligible.has(id) || !!myList?.rank(id);

  // Who's on which team: board cells (incl. captains/package deals), then trades
  const teamOf = new Map<string, string>();
  for (const c of data.board?.grid.flat() ?? []) if (c.playerId) teamOf.set(c.playerId, c.teamId);
  for (const [pid, tid] of Object.entries(data.currentTeam)) teamOf.set(pid, tid);
  const teamName = new Map(data.teams.map((t) => [t.id, t.name]));
  const markers = new Map([
    ...(data.board?.grid.flat() ?? []).filter((c) => c.marker && c.playerId).map((c) => [c.playerId!, c.marker] as const),
    // Before the draft, captains/package deals aren't on the board yet
    ...data.locked.map((l) => [l.playerId, l.marker] as const),
  ]);
  const undraftedIds = new Set(data.available);

  const expected = expectedSpots(data, (p) => statsOf(p)?.average.overall);
  const fieldValue = (p: BoardPlayer, name: string) => p.info.find((i) => i.label === name)?.value ?? "";
  // The league's default sort (first or last name), or average pick (new players by the official mock, then last)
  const compare = comparePlayers(data, sort, expected);
  const everyone = Object.values(data.players)
    .filter(
      (p) =>
        (!position || p.positionId === position) &&
        (!q || p.name.toLowerCase().includes(q) || p.info.some((i) => i.value.toLowerCase().includes(q))) &&
        Object.entries(fieldFilter).every(([name, v]) => !v || fieldValue(p, name) === v),
    )
    .sort(compare);

  // Captains, sorted by xRank or Avg pick: who's likely left at each of their next picks if every team drafts in
  // this order (each team takes the best player it can still use: positions and package deals count)
  const ranked = sort === "xrank" || sort === "avg";
  const rankingKey = ranked
    ? Object.values(data.players)
        .filter((p) => undraftedIds.has(p.id))
        .sort(compare)
        .map((p) => p.id)
    : [];
  const likelyAt = useLikely(data, rankingKey).mine;
  // Captains can't pick other captains or package deals, so their list leaves them out
  const captainView = data.viewer.captainOf.length > 0 && !data.viewer.isAdmin;
  const undrafted = everyone.filter((p) => undraftedIds.has(p.id) && !(captainView && markers.get(p.id)));
  // Coaching captains aren't on a team's roster, so they're in neither list
  const drafted = everyone.filter((p) => !undraftedIds.has(p.id) && teamOf.has(p.id));

  // Locked: the final results, in draft order ("#1 Pat Morgan (Team Casey)")
  if (data.season.status === "locked" && data.board) {
    const results = data.board.grid
      .flat()
      .filter((c) => c.playerId && (!q || data.players[c.playerId]?.name.toLowerCase().includes(q)))
      .sort((a, b) => a.overall - b.overall);
    const leftOver = undrafted;
    return (
      <div className="space-y-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search players"
          aria-label="Search players"
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base sm:w-56 dark:border-neutral-700 dark:bg-neutral-900"
        />
        <section className="space-y-2">
          <h2 className="text-lg font-bold">Draft results</h2>
          <ol className="space-y-1">
            {results.map((c) => {
              const p = data.players[c.playerId!];
              const now = data.currentTeam[c.playerId!] ?? c.teamId;
              return (
                <li key={c.overall}>
                  <button
                    type="button"
                    onClick={() => onOpen(p.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:brightness-95 dark:hover:brightness-125"
                    style={colorOf(p.id) ? { backgroundColor: `${colorOf(p.id)}1a` } : undefined}
                  >
                    <span className="w-9 shrink-0 text-right text-sm font-semibold text-neutral-500">#{c.overall}</span>
                    <Avatar player={p} size="h-8 w-8 text-xs" />
                    <span className="min-w-0 flex-1 truncate">
                      {p.name} <span className="text-neutral-500">({teamName.get(now)})</span>
                      {now !== c.teamId && <span className="text-xs text-neutral-500"> · traded from {teamName.get(c.teamId)}</span>}
                    </span>
                    {c.marker && (
                      <span className="text-xs" title={c.marker === "captain" ? "Captain" : dealTitle(data, c.teamId)}>
                        {c.marker === "captain" ? (
                          <span className="text-amber-500">★</span>
                        ) : (
                          <Icon name="link" label={dealTitle(data, c.teamId)} />
                        )}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
        {leftOver.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">
              Undrafted <span className="font-normal text-neutral-500">({leftOver.length})</span>
            </h2>
            <ul className="space-y-1">
              {leftOver.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(p.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left"
                  >
                    <Avatar player={p} size="h-8 w-8 text-xs" />
                    <span className="truncate">{p.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  const byPosition = (list: BoardPlayer[]) =>
    sort === "position" && data.positions.length
      ? [
          ...data.positions.map((p) => ({ key: p.id, name: p.name, color: p.color, list: list.filter((x) => x.positionId === p.id) })),
          { key: "none", name: "No position", color: "", list: list.filter((x) => !x.positionId) },
        ].filter((g) => g.list.length)
      : [{ key: "all", name: "", color: "", list }];

  const section = (title: string, list: BoardPlayer[], showTeam: boolean) => (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">
        {title} <span className="font-normal text-neutral-500">({list.length})</span>
      </h2>
      {list.length === 0 ? (
        <p className="text-sm text-neutral-500">
          {q || position ? "No one matches." : showTeam ? "No one yet." : "Everyone's been drafted."}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {byPosition(list).map((g) => (
            <div key={g.key} className="space-y-1.5">
              {g.name && (
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {g.color && <span className="h-3 w-3 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />}
                  {g.name} <span className="font-normal text-neutral-500">({g.list.length})</span>
                </h3>
              )}
              <ul className="space-y-1">
                {g.list.map((p) => (
                  <Fragment key={p.id}>
                    {!showTeam && likelyAt.has(p.id) && (
                      <li
                        className="flex items-center gap-2 pt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                        title="If every team drafts in this order, taking the best player it can still use"
                      >
                        <span className="h-0 flex-1 border-t-2 border-dashed border-emerald-600/70" aria-hidden />
                        Your pick #{likelyAt.get(p.id)} · likely here
                        <span className="h-0 w-4 border-t-2 border-dashed border-emerald-600/70" aria-hidden />
                      </li>
                    )}
                    <li className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen(p.id)}
                        className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:brightness-95 dark:hover:brightness-125 ${
                          !showTeam && pick.canPick && !pick.pickable.has(p.id) ? "opacity-35" : ""
                        }`}
                        style={colorOf(p.id) ? { backgroundColor: `${colorOf(p.id)}1a` } : undefined}
                      >
                        <Avatar player={p} size="h-8 w-8 text-xs" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate">{p.name}</span>
                            {markers.get(p.id) === "captain" && (
                              <span className="text-amber-500" title="Captain">
                                ★
                              </span>
                            )}
                            {(markers.get(p.id) === "deal" || (p.partner && !markers.get(p.id))) && (
                              <span
                                title={
                                  p.partner
                                    ? `Package deal with ${p.partner}`
                                    : dealTitle(data, teamOf.get(p.id) ?? data.locked.find((l) => l.playerId === p.id)?.teamId)
                                }
                              >
                                <Icon
                                  name="link"
                                  label={
                                    p.partner
                                      ? `Package deal with ${p.partner}`
                                      : dealTitle(data, teamOf.get(p.id) ?? data.locked.find((l) => l.playerId === p.id)?.teamId)
                                  }
                                />
                              </span>
                            )}
                          </span>
                          {showTeam && teamOf.get(p.id) && (
                            <span className="block truncate text-xs text-neutral-500">{teamName.get(teamOf.get(p.id)!)}</span>
                          )}
                          {!showTeam && sort === "avg" && (
                            <span className="block truncate text-xs text-neutral-500">{expected.get(p.id)?.label ?? "??"}</span>
                          )}
                          {!showTeam && sort === "xrank" && (
                            <span className="block truncate text-xs text-neutral-500">
                              {data.xrank[p.id] ? `xRank #${data.xrank[p.id]}` : "??"}
                            </span>
                          )}
                          {!showTeam && sortField && (
                            <span className="block truncate text-xs text-neutral-500">
                              {sortField.name}: {fieldValue(p, sortField.name) || "??"}
                            </span>
                          )}
                          {!showTeam && p.info.length > 0 && (
                            <span className="block truncate text-xs text-neutral-500">{p.info.map((i) => i.value).join(" · ")}</span>
                          )}
                        </span>
                      </button>
                      {!showTeam && canList && canAdd(p.id) && <ListToggle list={myList!} playerId={p.id} />}
                    </li>
                  </Fragment>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search players"
          aria-label="Search players"
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base sm:w-56 dark:border-neutral-700 dark:bg-neutral-900"
        />
        <select
          value={sort}
          onChange={(e) => chooseSort(e.target.value as typeof sort)}
          aria-label="Sort players"
          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
        >
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {choiceFields.map((f) => (
          <select
            key={f.id}
            value={fieldFilter[f.name] ?? ""}
            onChange={(e) => setFieldFilter((x) => ({ ...x, [f.name]: e.target.value }))}
            aria-label={`Filter by ${f.name}`}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            <option value="">{f.name}: any</option>
            {f.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ))}
        {data.positions.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {[{ id: "", name: "All", color: "" }, ...data.positions].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPosition(p.id)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                  position === p.id
                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50"
                    : "border-neutral-300 dark:border-neutral-700"
                }`}
              >
                {p.color && <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />}
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* Everyone still available, queued players included (their # shows on the + button); the queue has its own tab */}
      {section("Undrafted", undrafted, false)}
      {section("Drafted", drafted, true)}
    </div>
  );
}
