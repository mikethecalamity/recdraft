import Link from "next/link";
import { contactRules } from "@/lib/contact-rules";
import { HideWhilePending } from "@/components/undo-later";
import { captainContactProblems, loadSeasonData, seasonDates, seasonProblems } from "@/lib/seasons";
import type { requireLeagueAdmin } from "@/lib/auth";
import type { League, Season } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";
import { PagedList } from "@/components/pager";
import { ArchiveButton, DeleteSeasonButton, StartDraftButton, VisibilityToggle } from "./season-controls";

type Db = Awaited<ReturnType<typeof requireLeagueAdmin>>["supabase"];

export { StatusBadge };

/** Active seasons (with Start Draft) and archived/imported past seasons. */
export async function SeasonsList({ league, seasons, supabase }: { league: League; seasons: Season[]; supabase: Db }) {
  const active = seasons.filter((s) => !s.archived_at && !s.is_historical);
  // Most recent first
  const past = seasons
    .filter((s) => s.archived_at || s.is_historical)
    .sort((a, b) => (b.starts_on ?? "").localeCompare(a.starts_on ?? "") || b.name.localeCompare(a.name));
  const problems = new Map(
    await Promise.all(
      active
        .filter((s) => s.status === "setup")
        .map(async (s) => {
          const data = await loadSeasonData(supabase, s);
          const contacts = await captainContactProblems(
            supabase,
            data.teams.map((t) => t.captain_player_id),
            data.players,
            contactRules(league),
          );
          return [s.id, [...seasonProblems(data), ...contacts]] as const;
        }),
    ),
  );

  const row = (s: Season, actions: React.ReactNode) => (
    // Each season is its own box: hovering it highlights the outline, and the whole box opens the season
    // (hidden while its delete waits on the Undo bar)
    <HideWhilePending key={s.id} id={s.id}>
      <li
        key={s.id}
        className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 p-4 transition hover:border-emerald-500 dark:border-neutral-800 dark:hover:border-emerald-500"
      >
        <Link href={`/${league.slug}/admin/seasons/${s.slug}`} className="min-w-0 after:absolute after:inset-0 after:rounded-xl">
          <span className="flex items-center gap-2 font-semibold">
            {s.name} <StatusBadge season={s} />
          </span>
          <span className="block text-sm text-neutral-500">{seasonDates(s) || "No dates set"}</span>
        </Link>
        <span className="relative z-10 flex items-center gap-1">{actions}</span>
      </li>
    </HideWhilePending>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Active seasons <span className="font-normal text-neutral-500">({active.length})</span>
          </h2>
          <Link
            href={`/${league.slug}/admin/seasons/new`}
            className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            + New season
          </Link>
        </div>
        {active.length ? (
          <ul className="space-y-2">
            {active.map((s) =>
              row(
                s,
                <>
                  {s.status === "setup" && (
                    <>
                      {(problems.get(s.id)?.length ?? 0) > 0 && (
                        <Link
                          href={`/${league.slug}/admin/seasons/${s.slug}`}
                          className="text-xs text-amber-600 hover:underline dark:text-amber-400"
                        >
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
                  <DeleteSeasonButton leagueSlug={league.slug} seasonSlug={s.slug} seasonId={s.id} seasonName={s.name} status={s.status} />
                </>,
              ),
            )}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">No active seasons. Create one to set up its draft.</p>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Past seasons <span className="font-normal text-neutral-500">({past.length})</span>
          </h2>
          <Link
            href={`/${league.slug}/admin/seasons/import`}
            className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            + Import
          </Link>
        </div>
        {past.length > 0 ? (
          <PagedList
            items={past.map((s) =>
              row(
                s,
                <>
                  <VisibilityToggle leagueSlug={league.slug} seasonSlug={s.slug} isPrivate={s.is_private} />
                  {s.archived_at ? (
                    <ArchiveButton leagueSlug={league.slug} seasonSlug={s.slug} archived status={s.status} />
                  ) : (
                    // Imported seasons: no archive, but they can be deleted (e.g. a bad import)
                    <DeleteSeasonButton
                      leagueSlug={league.slug}
                      seasonSlug={s.slug}
                      seasonId={s.id}
                      seasonName={s.name}
                      status={s.status}
                    />
                  )}
                </>,
              ),
            )}
          />
        ) : (
          <p className="text-sm italic text-neutral-500">Archived seasons show up here</p>
        )}
      </section>
    </div>
  );
}
