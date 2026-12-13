import Link from "next/link";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { defaultTeamNamesById } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { Season } from "@/lib/types";

export const metadata = { title: "Mock drafts" };

/** Every mock draft in the league's current seasons: the official one, and each captain's own. */
export default function MockDraftsPage({ params }: PageProps<"/[league]/admin/mock-drafts">) {
  return (
    <Suspense fallback={<Page title="Mock drafts">Loading…</Page>}>
      <MockDrafts params={params} />
    </Suspense>
  );
}

const day = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

async function MockDrafts({ params }: Pick<PageProps<"/[league]/admin/mock-drafts">, "params">) {
  const { league: slug } = await params;
  const { league } = await requireLeagueAdmin(slug);
  const db = createAdminClient();
  const { data: seasons } = await db
    .from("seasons")
    .select("*")
    .eq("league_id", league.id)
    .is("archived_at", null)
    .eq("is_historical", false)
    .order("created_at", { ascending: false })
    .returns<Season[]>();
  const ids = (seasons ?? []).map((s) => s.id);
  const [{ data: teams }, { data: mocks }] = ids.length
    ? await Promise.all([
        db
          .from("teams")
          .select("id, season_id, name, captain_player_id, players!teams_captain_player_id_fkey(first_name, last_name)")
          .in("season_id", ids)
          .returns<
            {
              id: string;
              season_id: string;
              name: string | null;
              captain_player_id: string;
              players: { first_name: string; last_name: string } | null;
            }[]
          >(),
        db
          .from("mock_drafts")
          .select("season_id, team_id, updated_at")
          .in("season_id", ids)
          .returns<{ season_id: string; team_id: string | null; updated_at: string }[]>(),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <Page title="Mock drafts" back={{ href: `/${league.slug}/admin`, label: league.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        The league&apos;s official mock draft for each season, and the private ones captains make for themselves.
      </p>
      {!seasons?.length && <p className="text-neutral-500">No current seasons.</p>}
      {(seasons ?? []).map((season) => {
        const official = mocks?.find((m) => m.season_id === season.id && m.team_id === null);
        const seasonTeams = (teams ?? []).filter((t) => t.season_id === season.id);
        const names = defaultTeamNamesById(seasonTeams, (id) => {
          const t = seasonTeams.find((x) => x.captain_player_id === id);
          return t?.players ?? undefined;
        });
        const rows = seasonTeams
          .map((t) => ({ t, name: t.name ?? names.get(t.id) ?? "Team", mock: mocks?.find((m) => m.team_id === t.id) }))
          .sort((a, b) => Number(!!b.mock) - Number(!!a.mock) || a.name.localeCompare(b.name));
        return (
          <section key={season.id} className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
            <h2 className="text-lg font-bold">{season.name}</h2>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-violet-50 px-3 py-2 dark:bg-violet-950/40">
              <span>
                <span className="font-medium">Official mock draft</span>{" "}
                <span className="text-sm text-neutral-500">{official ? `· updated ${day(official.updated_at)}` : "· not made yet"}</span>
              </span>
              <span className="flex gap-3 text-sm">
                {official && (
                  <Link href={`/${league.slug}/${season.slug}?tab=mock`} className="text-emerald-700 hover:underline dark:text-emerald-400">
                    View
                  </Link>
                )}
                {season.status === "setup" && (
                  <Link
                    href={`/${league.slug}/admin/seasons/${season.slug}/mock`}
                    className="text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {official ? "Edit" : "Make one"}
                  </Link>
                )}
              </span>
            </div>
            {rows.length > 0 ? (
              <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
                {rows.map(({ t, name, mock }) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="font-medium">{name}</span>
                      {t.players && (
                        <span className="text-neutral-500">
                          {" "}
                          ({t.players.first_name} {t.players.last_name})
                        </span>
                      )}
                      <span className="block text-xs text-neutral-500">
                        {mock ? `Captain's mock · updated ${day(mock.updated_at)}` : "No mock draft yet"}
                      </span>
                    </span>
                    {mock && (
                      <Link
                        href={`/${league.slug}/admin/mock-drafts/${season.slug}/${t.id}`}
                        className="shrink-0 text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        View
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-500">No captains yet.</p>
            )}
          </section>
        );
      })}
    </Page>
  );
}
