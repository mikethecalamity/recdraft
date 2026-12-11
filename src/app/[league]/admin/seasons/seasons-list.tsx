import Link from "next/link";
import { captainContactProblems, loadSeasonData, seasonDates, seasonProblems } from "@/lib/seasons";
import type { requireLeagueAdmin } from "@/lib/auth";
import type { League, Season } from "@/lib/types";
import { ArchiveButton, DeleteSeasonButton, StartDraftButton } from "./season-controls";

type Db = Awaited<ReturnType<typeof requireLeagueAdmin>>["supabase"];

export function StatusBadge({ season }: { season: Season }) {
  const styles: Record<string, [string, string]> = {
    setup: ["Pre-draft", "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"],
    drafting: ["Drafting", "bg-red-600 text-white"],
    complete: ["Draft done", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
    locked: ["Locked", "bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200"],
  };
  const [label, cls] = season.is_historical ? ["Imported", styles.locked[1]] : styles[season.status];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

/** Active seasons (with Start Draft) and archived/imported past seasons. */
export async function SeasonsList({ league, seasons, supabase }: { league: League; seasons: Season[]; supabase: Db }) {
  const active = seasons.filter((s) => !s.archived_at && !s.is_historical);
  const past = seasons.filter((s) => s.archived_at || s.is_historical);
  const problems = new Map(
    await Promise.all(
      active
        .filter((s) => s.status === "setup")
        .map(async (s) => {
          const data = await loadSeasonData(supabase, s);
          const contacts = await captainContactProblems(supabase, data.teams.map((t) => t.captain_player_id), data.players);
          return [s.id, [...seasonProblems(data), ...contacts]] as const;
        }),
    ),
  );

  const row = (s: Season, actions: React.ReactNode) => (
    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
      <Link href={`/${league.slug}/admin/seasons/${s.slug}`} className="min-w-0 hover:underline">
        <span className="flex items-center gap-2 font-semibold">
          {s.name} <StatusBadge season={s} />
        </span>
        <span className="block text-sm text-neutral-500">{seasonDates(s) || "No dates set"}</span>
      </Link>
      <span className="flex items-center gap-1">{actions}</span>
    </li>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Active seasons</h2>
          <span className="flex gap-4">
            <Link href={`/${league.slug}/admin/seasons/import`} className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              Import past season
            </Link>
            <Link href={`/${league.slug}/admin/seasons/new`} className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              + New season
            </Link>
          </span>
        </div>
        {active.length ? (
          <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 p-4 dark:divide-neutral-800 dark:border-neutral-800">
            {active.map((s) =>
              row(
                s,
                <>
                  {s.status === "setup" && (
                    <>
                      {(problems.get(s.id)?.length ?? 0) > 0 && (
                        <Link href={`/${league.slug}/admin/seasons/${s.slug}`} className="text-xs text-amber-600 hover:underline dark:text-amber-400">
                          {problems.get(s.id)!.length} to fix
                        </Link>
                      )}
                      <StartDraftButton
                        leagueSlug={league.slug}
                        seasonSlug={s.slug}
                        seasonName={s.name}
                        orderMode={s.order_mode}
                        problem={problems.get(s.id)?.[0]}
                      />
                    </>
                  )}
                  {s.status !== "setup" && (
                    <Link
                      href={`/${league.slug}/admin/seasons/${s.slug}`}
                      className="rounded-lg border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                    >
                      Open
                    </Link>
                  )}
                  {(s.status === "complete" || s.status === "locked") && (
                    <ArchiveButton leagueSlug={league.slug} seasonSlug={s.slug} archived={false} status={s.status} />
                  )}
                  <DeleteSeasonButton leagueSlug={league.slug} seasonSlug={s.slug} seasonName={s.name} status={s.status} />
                </>,
              ),
            )}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">No active seasons. Create one to set up its draft.</p>
        )}
      </section>

      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Past seasons</h2>
          <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 p-4 dark:divide-neutral-800 dark:border-neutral-800">
            {past.map((s) =>
              row(
                s,
                s.archived_at ? (
                  <ArchiveButton leagueSlug={league.slug} seasonSlug={s.slug} archived status={s.status} />
                ) : (
                  // Imported seasons: no archive, but they can be deleted (e.g. a bad import)
                  <DeleteSeasonButton leagueSlug={league.slug} seasonSlug={s.slug} seasonName={s.name} status={s.status} />
                ),
              ),
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
