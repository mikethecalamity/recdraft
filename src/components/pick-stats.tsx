import { formatPick, type PickStats } from "@/lib/pick-stats";

/** Average / Most recent / Highest / Lowest, for a player card or profile. */
export function PickStatsList({ stats }: { stats: PickStats | null }) {
  if (!stats) return null;
  const rows: [string, string][] = [
    ["Average", `R${stats.average.round} (#${stats.average.overall})`],
    ["Most recent", `${formatPick(stats.mostRecent)} · ${stats.mostRecent.season}`],
  ];
  if (stats.count > 1) {
    rows.push(
      ["Highest", `${formatPick(stats.highest)} · ${stats.highest.season}`],
      ["Lowest", `${formatPick(stats.lowest)} · ${stats.lowest.season}`],
    );
  }
  return (
    <dl
      className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm"
      title={`From ${stats.count} draft${stats.count === 1 ? "" : "s"} (not counting seasons as a captain or in a package deal). The average counts recent drafts more.`}
    >
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-neutral-500">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
