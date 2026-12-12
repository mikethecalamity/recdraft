"use client";

import { useState, type ReactNode } from "react";
import { rankTies, topDistinct, type Analytics, type Leader } from "@/lib/analytics";

/** The analytics boards, with "Show top N" (ties all shown, sharing a rank). */
export function AnalyticsView({ stats }: { stats: Analytics }) {
  const [n, setN] = useState(5);
  const board = (title: string, leaders: Leader[], note?: string, empty?: string) => (
    <Board title={title} note={note} leaders={leaders} n={n} empty={empty} />
  );
  return (
    <div className="space-y-8">
      <label className="flex items-center gap-2 text-sm">
        <span className="text-neutral-500">Show top</span>
        <input
          type="number"
          min={1}
          max={50}
          value={n}
          onChange={(e) => setN(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
          className="w-16 rounded-lg border border-neutral-300 bg-white px-2 py-1 text-center dark:border-neutral-700 dark:bg-neutral-900"
          aria-label="How many places to show"
        />
        <span className="text-xs text-neutral-500">Ties share a place, so a list can show more.</span>
      </label>

      <Section title="Player records">
        {board("Most seasons", stats.players.mostSeasons)}
        {board("Most championships", stats.players.mostTitles, undefined, "No champions picked yet")}
        {board("Most consistent draft spot", stats.players.consistent, "Taken in about the same spot every time (3+ drafts)")}
        {board("Most first-round picks", stats.players.firstRounders)}
        {board("Most #1 overall picks", stats.players.numberOnes)}
        {board("Longest streak", stats.players.longestStreak)}
        {board("Played for the most captains", stats.players.mostCaptains)}
        {board("Biggest risers", stats.players.risers, "Draft spot, one season to their next")}
        {board("Biggest drops", stats.players.fallers, "Draft spot, one season to their next")}
      </Section>

      <Section title="Captains">
        {board("Most championships as captain", stats.captains.captainTitles, undefined, "No champions picked yet")}
        {board("Most times captain", stats.captains.mostCaptained)}
        {board(
          "Favorite picks",
          stats.captains.favorites,
          "Captain → the player they had most. 🔗 mostly package deals",
          "No repeat picks yet",
        )}
        {board("Winning draft spot", stats.captains.winningSlots, "Where each champion picked in round 1", "No champions picked yet")}
      </Section>

      {stats.rounds.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">Rounds</h2>
          <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500 dark:bg-neutral-900">
                <tr>
                  <th className="px-3 py-2">Round</th>
                  <th className="px-3 py-2">Taken in this round most</th>
                  <th className="px-3 py-2">Top position</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {stats.rounds.map((r) => (
                  <tr key={r.round}>
                    <td className="px-3 py-2 font-semibold">R{r.round}</td>
                    <td className="px-3 py-2">
                      {r.regulars.length ? (
                        <>
                          <span className="font-medium">{r.regulars.join(", ")}</span>{" "}
                          <span className="text-neutral-500">({r.times} times)</span>
                        </>
                      ) : (
                        <span className="text-neutral-400">No one twice yet</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.position ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.position.color }} aria-hidden />
                          {r.position.name} <span className="text-neutral-500">({r.position.share}%)</span>
                        </span>
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Section title="League">
        {stats.league.returning.length > 0 && (
          <Card title="New and returning players" note="Each season after the first">
            <Returning rows={stats.league.returning} />
          </Card>
        )}
        {stats.league.positions.length > 0 && (
          <Card title="Positions" note="Average pick: lower means drafted earlier">
            <Positions rows={stats.league.positions} />
          </Card>
        )}
        {board("Best duos", stats.league.duos, "Teammates the most seasons. 🔗 mostly package deals", "No repeat teammates yet")}
        {board("Winning duos", stats.league.winningDuos, "Won together the most. 🔗 mostly package deals", "No pair has won twice yet")}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div>
        <h3 className="font-semibold">{title}</h3>
        {note && <p className="text-xs text-neutral-500">{note}</p>}
      </div>
      {children}
    </div>
  );
}

function Board({
  title,
  note,
  leaders,
  n,
  empty = "Not enough drafts yet",
}: {
  title: string;
  note?: string;
  leaders: Leader[];
  n: number;
  empty?: string;
}) {
  const shown = topDistinct(leaders, n);
  const ranks = rankTies(shown.map((l) => l.score));
  return (
    <Card title={title} note={note}>
      {shown.length ? (
        // Lots of ties: the list scrolls instead of growing
        <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-sm">
          {shown.map((l, i) => (
            <li key={`${l.name}-${i}`} className="flex items-baseline gap-2">
              <span className="w-5 shrink-0 text-right text-xs text-neutral-400">{ranks[i]}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">
                  {l.name}
                  {l.chain && (
                    <span className="ml-1" title="Mostly package deals">
                      🔗
                    </span>
                  )}
                </span>
                {l.detail && <span className="block text-xs text-neutral-500">{l.detail}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{l.value}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-neutral-400">{empty}</p>
      )}
    </Card>
  );
}

function Returning({ rows }: { rows: { season: string; returning: number; new: number }[] }) {
  const most = Math.max(...rows.map((r) => r.returning + r.new), 1);
  return (
    <div className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <div key={r.season} className="flex items-center gap-2">
          <span className="w-24 shrink-0 truncate text-xs text-neutral-500">{r.season}</span>
          <span className="flex h-4 flex-1 overflow-hidden rounded">
            <span className="bg-emerald-600" style={{ width: `${(100 * r.returning) / most}%` }} title={`${r.returning} returning`} />
            <span className="bg-sky-400" style={{ width: `${(100 * r.new) / most}%` }} title={`${r.new} new`} />
          </span>
          <span className="w-16 shrink-0 text-right text-xs tabular-nums text-neutral-500">
            {r.returning}+{r.new}
          </span>
        </div>
      ))}
      <p className="flex gap-4 pt-1 text-xs text-neutral-500">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Returning
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> New
        </span>
      </p>
    </div>
  );
}

function Positions({ rows }: { rows: { id: string; name: string; color: string; count: number; average: number }[] }) {
  const most = Math.max(...rows.map((r) => r.average), 1);
  return (
    <div className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <span className="flex w-24 shrink-0 items-center gap-1.5 truncate text-xs">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
            {r.name}
          </span>
          <span className="h-4 flex-1 overflow-hidden rounded bg-neutral-100 dark:bg-neutral-800">
            <span className="block h-full rounded" style={{ width: `${(100 * r.average) / most}%`, backgroundColor: r.color }} />
          </span>
          <span className="w-16 shrink-0 text-right text-xs tabular-nums text-neutral-500">#{r.average.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}
