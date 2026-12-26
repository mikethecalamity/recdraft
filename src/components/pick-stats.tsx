import { Icon } from "@/components/icon";
import { formatPick, type Pick, type PickStats } from "@/lib/pick-stats";

function Marker({ pick }: { pick: Pick }) {
  if (pick.marker === "captain")
    return (
      <span className="ml-1 text-amber-500" title="Captain">
        ★
      </span>
    );
  if (pick.marker === "deal")
    return (
      <span className="ml-1" title="Package deal">
        <Icon name="link" label="Package deal" />
      </span>
    );
  return null;
}

/** Average / Most recent / Highest / Lowest, for a player card or profile. */
export function PickStatsList({ stats }: { stats: PickStats | null }) {
  if (!stats) return null;
  const rows: [string, string, Pick | null][] = [
    ["Average", `R${stats.average.round} (#${stats.average.overall})`, null],
    ["Most recent", `${formatPick(stats.mostRecent)} · ${stats.mostRecent.season}`, stats.mostRecent],
  ];
  if (stats.count > 1) {
    rows.push(
      ["Highest", `${formatPick(stats.highest)} · ${stats.highest.season}`, stats.highest],
      ["Lowest", `${formatPick(stats.lowest)} · ${stats.lowest.season}`, stats.lowest],
    );
  }
  return (
    <dl
      className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm"
      title={`From ${stats.count} draft${stats.count === 1 ? "" : "s"}. The average counts recent drafts more.`}
    >
      {rows.map(([label, value, pick]) => (
        <div key={label} className="contents">
          <dt className="text-neutral-500">{label}</dt>
          <dd>
            {value}
            {pick && <Marker pick={pick} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}
