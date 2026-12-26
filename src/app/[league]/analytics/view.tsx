"use client";

import { Icon } from "@/components/icon";
import { Tip } from "@/components/tip";
import { WithIcons } from "@/components/trophy";
import { useState, type ReactNode } from "react";
import { rankTies, topDistinct, type Analytics, type Leader } from "@/lib/analytics";

/** The analytics boards, with "Show top N" (ties all shown, sharing a rank). */
export function AnalyticsView({ stats, afterRounds }: { stats: Analytics; afterRounds?: ReactNode }) {
  const [n, setN] = useState(5);
  const board = (title: string, leaders: Leader[], note?: string, empty?: string, withoutDeals?: Leader[]) => (
    <Board title={title} note={note} leaders={leaders} n={n} empty={empty} withoutDeals={withoutDeals} />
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
        <span className="text-xs text-neutral-500">(Ties share a place, so a list can show more)</span>
      </label>

      <Section title="Player records">
        {board("Most seasons", stats.players.mostSeasons)}
        {board("Most championships", stats.players.mostTitles, undefined, "No champions picked yet")}
        {board("Most consistent draft spot", stats.players.consistent, "Taken in about the same spot every season (3+ drafts)")}
        {board("Most #1 overall picks", stats.players.numberOnes, "First player actually drafted, excluding captains and package deals")}
        {board("Longest streak", stats.players.longestStreak)}
        {board("Played for the most captains", stats.players.mostCaptains, "Different captains who've had them on their team")}
        {board("Biggest risers (back-to-back seasons)", stats.players.risers)}
        {board("Biggest drops (back-to-back seasons)", stats.players.fallers)}
        {board("Biggest risers (career)", stats.players.careerRisers)}
        {board("Biggest drops (career)", stats.players.careerFallers)}
      </Section>

      <Section title="Captains">
        {board("Most championships as captain", stats.captains.captainTitles, undefined, "No champions picked yet")}
        {board("Most times captain", stats.captains.mostCaptained)}
        {board(
          "Favorite picks",
          stats.captains.favorites,
          "Captain → the player they had most. 🔗 mostly package deals",
          "No repeat picks yet",
          stats.captains.favoritesNoDeals,
        )}
        <Board
          title="Winning draft spot"
          note="Where each champion picked in round 1"
          leaders={stats.captains.winningSlots}
          n={1000}
          empty="No champions picked yet"
        />
      </Section>

      {stats.rounds.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">Rounds</h2>
          <p className="-mt-2 text-xs text-neutral-500">
            Who&apos;s been taken in each round most. The % is how many of their drafts they went in that round. Tap a round to see the rest
            of its top {n}.
          </p>
          <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {stats.rounds.map((r) => (
              <RoundRow key={r.round} round={r} n={n} />
            ))}
          </div>
        </section>
      )}

      {afterRounds}

      <Section title="League">
        {stats.league.returning.length > 0 && (
          <Card title="New and returning players" note="Each season after the first">
            <Returning rows={stats.league.returning} />
          </Card>
        )}
        {board(
          "Best duos",
          stats.league.duos,
          "Teammates the most seasons. 🔗 mostly package deals",
          "No repeat teammates yet",
          stats.league.noDeals.duos,
        )}
        {board(
          "Winning duos",
          stats.league.winningDuos,
          "Won together the most. 🔗 mostly package deals",
          "No pair has won twice yet",
          stats.league.noDeals.winningDuos,
        )}
        {stats.league.winningTrios.length > 0 &&
          board(
            "Winning trios",
            stats.league.winningTrios,
            "Three teammates who won together more than once",
            undefined,
            stats.league.noDeals.winningTrios,
          )}
        {stats.league.winningQuartets.length > 0 &&
          board(
            "Winning quartets",
            stats.league.winningQuartets,
            "Four teammates who won together more than once",
            undefined,
            stats.league.noDeals.winningQuartets,
          )}
      </Section>

      {stats.positions.averages.length > 0 && (
        <Section title="Positions">
          {stats.positions.lift.length > 0 && stats.positions.list.length > 1 && (
            <Card
              title="Who goes early, adjusted for roster mix"
              note="Each round's share of a position vs that position's share of all picks. 1.8× means picked almost twice as often as its numbers suggest."
            >
              <Lift positions={stats.positions.list} rows={stats.positions.lift} />
            </Card>
          )}
          {stats.positions.goneBy.length > 0 && (
            <Card title="How fast each position disappears" note="% of that position already drafted by the end of each round">
              <GoneBy rows={stats.positions.goneBy} />
            </Card>
          )}
          <Card title="How early each position goes" note="The average overall pick for each position. Shorter bar = taken earlier.">
            <Positions rows={stats.positions.averages} />
          </Card>
          {stats.positions.firstLast.rows.length > 0 && (
            <Card title="First and last of each position" note="Average pick where the first and the last one goes">
              <FirstLast rows={stats.positions.firstLast.rows} total={stats.positions.firstLast.picksPerDraft} />
            </Card>
          )}
          {stats.positions.teamFirst.some((t) => t.all !== null) && (
            <Card
              title="When teams take their first of each position"
              note="Average round of a team's first player at that position (captains count)"
            >
              <TeamFirst rows={stats.positions.teamFirst} />
            </Card>
          )}
          {board(
            "First off the board",
            stats.positions.firstOff,
            "Position of each draft's first pick, excluding captains and package deals",
          )}
          {stats.positions.stars.map((p) => (
            <Board
              key={p.position.id}
              title={`Top ${p.position.name}`}
              note={`Earliest average pick as a ${p.position.name.toLowerCase()} (2+ drafts)`}
              leaders={p.leaders}
              n={n}
            />
          ))}
        </Section>
      )}
    </div>
  );
}

/** One round: its leader(s) on the line, the rest of the top N under a ▸ drop-down */
function RoundRow({ round, n }: { round: Analytics["rounds"][number]; n: number }) {
  const [open, setOpen] = useState(false);
  const shown = topDistinct(round.ranking, n);
  const ranks = rankTies(shown.map((l) => l.score));
  const leaders = shown.filter((_, i) => ranks[i] === 1);
  const rest = shown.filter((_, i) => ranks[i] > 1);
  return (
    <div className="px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          disabled={!rest.length}
          aria-expanded={open}
          className="flex w-14 shrink-0 items-center gap-1 font-semibold disabled:cursor-default"
        >
          <span className={`text-xs text-neutral-400 transition-transform ${open ? "rotate-90" : ""} ${rest.length ? "" : "invisible"}`}>
            <Icon name="chevron" />
          </span>
          R{round.round}
        </button>
        {/* Names on the left; the times and % on the right, lined up with the rest of the round below */}
        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
          {leaders.length ? (
            <>
              <span className="font-medium">{leaders.map((l) => l.name).join(", ")}</span>
              <span className="shrink-0 text-neutral-500 tabular-nums">
                <Tip
                  lines={
                    leaders.length === 1 ? leaders[0].tip : leaders.flatMap((l) => [`${l.name}:`, ...(l.tip ?? []).map((t) => `  ${t}`)])
                  }
                >
                  <WithIcons text={leaders[0].value} />
                </Tip>
              </span>
            </>
          ) : (
            <span className="text-neutral-400">No one twice yet</span>
          )}
        </span>
      </div>
      {open && rest.length > 0 && (
        // Tree: the rest of the round's top N, tucked under it
        <ol className="ml-7 mt-1 space-y-0.5 border-l border-neutral-200 pl-3 dark:border-neutral-800">
          {rest.map((l, i) => (
            <li key={`${l.name}-${i}`} className="flex items-baseline gap-2">
              <span className="w-5 shrink-0 text-right text-xs text-neutral-400">{ranks[leaders.length + i]}</span>
              <span className="min-w-0 flex-1">{l.name}</span>
              <span className="shrink-0 text-neutral-500 tabular-nums">
                <Tip lines={l.tip}>
                  <WithIcons text={l.value} />
                </Tip>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Heat map: rounds down, positions across; green = goes earlier than its numbers suggest, orange = later */
function Lift({
  positions,
  rows,
}: {
  positions: { id: string; name: string }[];
  rows: { round: number; cells: { positionId: string; ratio: number }[] }[];
}) {
  const tone = (r: number) =>
    r >= 1.5
      ? "bg-emerald-300 text-emerald-950 dark:bg-emerald-700 dark:text-emerald-50"
      : r >= 1.15
        ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100"
        : r <= 0.67
          ? "bg-orange-200 text-orange-950 dark:bg-orange-800 dark:text-orange-50"
          : r <= 0.87
            ? "bg-orange-50 text-orange-900 dark:bg-orange-950 dark:text-orange-100"
            : "bg-neutral-100 dark:bg-neutral-800";
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-center text-sm">
        <thead>
          <tr className="text-xs text-neutral-500">
            <th />
            {positions.map((p) => (
              <th key={p.id} className="font-medium">
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.round}>
              <td className="pr-1 text-left font-semibold">R{r.round}</td>
              {r.cells.map((c) => (
                <td key={c.positionId} className={`rounded-md py-1 tabular-nums ${tone(c.ratio)}`}>
                  {c.ratio.toFixed(1)}×
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-neutral-500">Green: goes earlier than its numbers suggest · Orange: later</p>
    </div>
  );
}

/** One line per position: % of it gone by the end of each round */
function GoneBy({ rows }: { rows: { position: { id: string; name: string; color: string }; points: number[] }[] }) {
  const rounds = rows[0]?.points.length ?? 0;
  const W = 340;
  const H = 170;
  const x = (i: number) => 40 + (rounds > 1 ? (i * (W - 60)) / (rounds - 1) : 0);
  const y = (pct: number) => 20 + ((100 - pct) * 120) / 100;
  return (
    <div className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Share of each position drafted by the end of each round">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={40} x2={W - 20} y1={y(v)} y2={y(v)} className="stroke-neutral-200 dark:stroke-neutral-800" />
            <text x={34} y={y(v) + 4} textAnchor="end" className="fill-neutral-500 text-[11px]">
              {v}%
            </text>
          </g>
        ))}
        {Array.from({ length: rounds }, (_, i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="fill-neutral-500 text-[11px]">
            R{i + 1}
          </text>
        ))}
        {rows.map((r) => (
          <polyline
            key={r.position.id}
            fill="none"
            stroke={r.position.color}
            strokeWidth={2.5}
            strokeLinejoin="round"
            points={r.points.map((p, i) => `${x(i)},${y(p)}`).join(" ")}
          />
        ))}
      </svg>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
        {rows.map((r) => (
          <span key={r.position.id} className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.position.color }} />
            {r.position.name}
          </span>
        ))}
      </p>
    </div>
  );
}

/** A bar per position from where its first one goes to where its last one goes */
function FirstLast({
  rows,
  total,
}: {
  rows: { position: { id: string; name: string; color: string }; first: number; last: number }[];
  total: number;
}) {
  const scale = Math.max(total, ...rows.map((r) => Math.ceil(r.last)), 1);
  return (
    <div className="space-y-3 text-sm">
      {rows.map((r) => (
        <div key={r.position.id}>
          <div className="flex justify-between gap-2">
            <span className="font-medium">{r.position.name}</span>
            <span className="text-xs text-neutral-500">
              first avg #{r.first.toFixed(0)} · last avg #{r.last.toFixed(0)}
            </span>
          </div>
          <div className="relative mt-1 h-2.5 rounded-full bg-neutral-100 dark:bg-neutral-800">
            <div
              className="absolute h-2.5 rounded-full"
              style={{
                left: `${((r.first - 1) * 100) / scale}%`,
                width: `${Math.max(2, ((r.last - r.first + 1) * 100) / scale)}%`,
                backgroundColor: r.position.color,
              }}
            />
          </div>
        </div>
      ))}
      <p className="flex justify-between text-[11px] text-neutral-400">
        <span>#1</span>
        <span>#{Math.round(scale / 2)}</span>
        <span>#{scale}</span>
      </p>
    </div>
  );
}

/** Every team vs champions: average round of a team's first player at each position */
function TeamFirst({ rows }: { rows: { position: { id: string; name: string }; all: number | null; champions: number | null }[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-neutral-500">
          <th className="py-1 font-medium" />
          <th className="font-medium">Every team</th>
          <th className="font-medium">Champions</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {rows
          .filter((r) => r.all !== null)
          .map((r) => {
            // Champions noticeably earlier (a third of a round or more): highlight it
            const earlier = r.champions !== null && r.all !== null && r.all - r.champions >= 0.3;
            return (
              <tr key={r.position.id}>
                <td className="py-1.5 font-medium">{r.position.name}</td>
                <td className="tabular-nums">R{r.all!.toFixed(1)}</td>
                <td className={`tabular-nums ${earlier ? "font-semibold text-amber-700 dark:text-amber-400" : ""}`}>
                  {r.champions !== null ? `R${r.champions.toFixed(1)}` : "—"}
                </td>
              </tr>
            );
          })}
      </tbody>
    </table>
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

function Card({ title, note, corner, children }: { title: string; note?: string; corner?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">{title}</h3>
          {corner}
        </div>
        {note && (
          <p className="text-xs text-neutral-500">
            <WithIcons text={note} />
          </p>
        )}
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
  withoutDeals,
}: {
  title: string;
  note?: string;
  leaders: Leader[];
  n: number;
  empty?: string;
  /** The list without package-deal seasons: gets a small "Hide package deals 🔗" switch */
  withoutDeals?: Leader[];
}) {
  const [hideDeals, setHideDeals] = useState(false);
  const shown = topDistinct(hideDeals && withoutDeals ? withoutDeals : leaders, n);
  const ranks = rankTies(shown.map((l) => l.score));
  return (
    <Card
      title={title}
      // Package deals hidden: the 🔗 key isn't needed
      note={hideDeals ? note?.replace(/\s*🔗 mostly package deals\.?/, "") : note}
      corner={
        withoutDeals && (
          <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-neutral-500">
            <input
              type="checkbox"
              checked={hideDeals}
              onChange={(e) => setHideDeals(e.target.checked)}
              className="h-3 w-3 accent-emerald-600"
            />
            Hide package deals <Icon name="link" />
          </label>
        )
      }
    >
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
                      <Icon name="link" label="Package deal" />
                    </span>
                  )}
                </span>
                {l.detail && (
                  <span className="block text-xs text-neutral-500">
                    <WithIcons text={l.detail} />
                  </span>
                )}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums">
                <Tip lines={l.tip}>
                  <WithIcons text={l.value} />
                </Tip>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-neutral-400">{empty}</p>
      )}
    </Card>
  );
}

function Returning({
  rows,
}: {
  rows: { season: string; returning: number; back?: number; new: number; backNames?: string[]; newNames: string[] }[];
}) {
  const most = Math.max(...rows.map((r) => r.returning + (r.back ?? 0) + r.new), 1);
  const list = (label: string, names: string[]) =>
    names.length ? [label, ...names.slice(0, 10), ...(names.length > 10 ? [`and ${names.length - 10} more`] : [])] : [];
  return (
    <div className="space-y-1.5 text-sm">
      {/* Lots of seasons: the bars scroll (like the other boxes), the key stays put at the bottom */}
      <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
        {rows.map((r) => (
          <div key={r.season} className="flex items-center gap-2">
            <span className="w-24 shrink-0 truncate text-xs text-neutral-500">{r.season}</span>
            <span className="flex h-4 flex-1 overflow-hidden rounded">
              <span
                className="bg-emerald-600"
                style={{ width: `${(100 * r.returning) / most}%` }}
                title={`${r.returning} from last season`}
              />
              <span
                className="bg-amber-400"
                style={{ width: `${(100 * (r.back ?? 0)) / most}%` }}
                title={`${r.back ?? 0} from an earlier season`}
              />
              <span className="bg-sky-500" style={{ width: `${(100 * r.new) / most}%` }} title={`${r.new} new`} />
            </span>
            <span className="w-20 shrink-0 text-right text-xs tabular-nums text-neutral-500">
              <Tip
                lines={
                  r.newNames.length || r.backNames?.length
                    ? [...list("From an earlier season:", r.backNames ?? []), ...list("New:", r.newNames)]
                    : ["Everyone played the season before"]
                }
              >
                {r.returning}+{r.back ?? 0}+{r.new}
              </Tip>
            </span>
          </div>
        ))}
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-neutral-500">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> From last season
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> From an earlier season
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> New
        </span>
      </p>
    </div>
  );
}

function Positions({ rows }: { rows: { id: string; name: string; color: string; count: number; average: number; tip: string[] }[] }) {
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
          <span className="w-16 shrink-0 text-right text-xs tabular-nums text-neutral-500">
            <Tip lines={r.tip}>#{r.average.toFixed(1)}</Tip>
          </span>
        </div>
      ))}
    </div>
  );
}
