import Link from "next/link";
import { HideWhilePending } from "@/components/undo-later";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { allRows } from "@/lib/all-rows";
import { requireLeagueAdmin } from "@/lib/auth";
import { compareByName, nameSortOf } from "@/lib/name-sort";
import { textingStatus } from "@/lib/sms";
import type { MockPick } from "@/lib/mock";
import { loadSeasonData } from "@/lib/seasons";
import { mockFinished } from "@/lib/sort-data";
import { InvitePersonalMock, MakeMyOwn, PersonalMockActions } from "./personal-mocks";
import { createAdminClient } from "@/lib/supabase/server";
import type { Season } from "@/lib/types";

export const metadata = { title: "Mock drafts" };

/** A season's mock drafts: the official one, and each captain's own. */
export default function MockDraftsPage({ params }: PageProps<"/[league]/admin/seasons/[season]/mock-drafts">) {
  return (
    <Suspense fallback={<Page title="Mock drafts">Loading…</Page>}>
      <MockDrafts params={params} />
    </Suspense>
  );
}

const day = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

async function MockDrafts({ params }: Pick<PageProps<"/[league]/admin/seasons/[season]/mock-drafts">, "params">) {
  const { league: slug, season: seasonSlug } = await params;
  const { league, user } = await requireLeagueAdmin(slug);
  const db = createAdminClient();
  const { data: seasons } = await db.from("seasons").select("*").eq("league_id", league.id).eq("slug", seasonSlug).returns<Season[]>();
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
          .select("season_id, team_id, updated_at, picks")
          .in("season_id", ids)
          .returns<{ season_id: string; team_id: string | null; updated_at: string; picks: MockPick[] }[]>(),
      ])
    : [{ data: [] }, { data: [] }];
  // Others' own mocks (invited people, admins)
  const { data: personal } = ids.length
    ? await db
        .from("personal_mocks")
        .select("id, season_id, kind, name, user_id, picks, updated_at, token, email, phone, trusted, verified_at")
        .in("season_id", ids)
        .returns<
          {
            id: string;
            season_id: string;
            kind: "guest" | "admin";
            name: string;
            user_id: string | null;
            token: string;
            email: string | null;
            phone: string | null;
            picks: MockPick[];
            updated_at: string | null;
            trusted: boolean;
            verified_at: string | null;
          }[]
        >()
    : { data: [] };
  // Each season's setup, to tell finished mocks from started ones
  const seasonData = new Map(await Promise.all((seasons ?? []).map(async (x) => [x.id, await loadSeasonData(db, x)] as const)));
  // People to invite: league players with an email (or a phone, once texting works)
  const texting = await textingStatus();
  const { data: roster } = await allRows((from, to) =>
    db
      .from("players")
      .select("id, first_name, last_name, player_contacts(email, phone)")
      .eq("league_id", league.id)
      .eq("is_active", true)
      .order("id")
      .range(from, to)
      .returns<
        { id: string; first_name: string; last_name: string; player_contacts: { email: string | null; phone: string | null } | null }[]
      >(),
  );
  const sort = nameSortOf(league);
  const people = (roster ?? [])
    .map((p) => ({
      id: p.id,
      name: `${p.first_name} ${p.last_name}`.trim(),
      person: p,
      email: !!p.player_contacts?.email?.trim(),
      phone: !!p.player_contacts?.phone?.trim(),
    }))
    .filter((p) => p.email || (texting.ready && p.phone))
    .sort((a, b) => compareByName(a.person, b.person, sort))
    .map(({ id, name, email, phone }) => ({ id, name, email, phone }));

  return (
    <Page title="Mock drafts" back={{ href: `/${league.slug}/admin/seasons/${seasonSlug}`, label: seasons?.[0]?.name ?? "Season" }}>
      <p className="-mt-2 text-sm text-neutral-500">The official mock draft, and the private ones captains make for themselves.</p>
      {!seasons?.length && <p className="text-neutral-500">Season not found.</p>}
      {(seasons ?? []).map((season) => {
        // The official mock: someone's own (promoted) or the season's own row
        const promoted = (personal ?? []).find((m) => m.id === season.official_mock_id);
        const official = promoted ?? mocks?.find((m) => m.season_id === season.id && m.team_id === null);
        // "Complete" (every spot filled; only those count toward xRank) or "In progress"
        const status = (picks: MockPick[], at: string | null) => {
          const data = seasonData.get(season.id);
          const done = data ? mockFinished(data, picks) : false;
          return `${done ? "Complete" : `In progress (${picks.length} picks)`}${at ? ` · updated ${day(at)}` : ""}`;
        };
        const seasonTeams = (teams ?? []).filter((t) => t.season_id === season.id);
        // Captains by name (the league's first/last setting)
        const rows = seasonTeams
          .map((t) => ({
            t,
            person: t.players ?? { first_name: "", last_name: "" },
            name: t.players ? `${t.players.first_name} ${t.players.last_name}`.trim() : "Captain",
            mock: mocks?.find((m) => m.team_id === t.id),
          }))
          .sort((a, b) => compareByName(a.person, b.person, sort));
        return (
          <section key={season.id} className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-violet-50 px-3 py-2 dark:bg-violet-950/40">
              <span>
                <span className="font-medium">Official mock draft</span>{" "}
                <span className="text-sm text-neutral-500">
                  {official ? `· ${promoted ? `${promoted.name} · ` : ""}${status(official.picks, official.updated_at)}` : "· not made yet"}
                </span>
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
                      <span className="font-medium">
                        {name}{" "}
                        <span title="Captain" aria-label="Captain">
                          ★
                        </span>
                      </span>
                      <span className="block text-xs text-neutral-500">
                        {mock ? status(mock.picks, mock.updated_at) : "No mock draft yet"}
                      </span>
                    </span>
                    {mock && (
                      <Link
                        href={`/${league.slug}/admin/seasons/${season.slug}/mock-drafts/${t.id}`}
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
            <PersonalSection
              league={league.slug}
              season={season}
              mine={user.id}
              mocks={(personal ?? []).filter((m) => m.season_id === season.id)}
              status={status}
              people={people}
              texting={texting}
            />
          </section>
        );
      })}
    </Page>
  );
}

/** Others' own mock drafts: people admins invited, and admins' own (Ⓐ) */
function PersonalSection({
  league,
  season,
  mine,
  mocks,
  status,
  people,
  texting,
}: {
  league: string;
  season: Season;
  mine: string;
  mocks: {
    id: string;
    kind: "guest" | "admin";
    name: string;
    user_id: string | null;
    picks: MockPick[];
    updated_at: string | null;
    token: string;
    email: string | null;
    phone: string | null;
    trusted: boolean;
    verified_at: string | null;
  }[];
  status: (picks: MockPick[], at: string | null) => string;
  people: { id: string; name: string; email: boolean; phone: boolean }[];
  texting: { ready: boolean; reason: string };
}) {
  // Others' own mocks stay editable until the draft is locked
  const open = season.status !== "locked" && !season.archived_at;
  const sorted = [...mocks].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Others</h3>
        {open && (
          <span className="flex flex-wrap gap-2">
            {/* Only until they have one (their Edit button takes over); back if theirs is deleted */}
            {!mocks.some((m) => m.kind === "admin" && m.user_id === mine) && <MakeMyOwn leagueSlug={league} seasonSlug={season.slug} />}
          </span>
        )}
      </div>
      {sorted.length > 0 ? (
        <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
          {sorted.map((m) => (
            <HideWhilePending key={m.id} id={m.id}>
              <li className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-medium">
                    {m.name}
                    {m.kind === "admin" && (
                      <span title="Admin" aria-label="Admin">
                        {" "}
                        Ⓐ
                      </span>
                    )}
                    {season.official_mock_id === m.id && (
                      <span className="ml-1.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-800 dark:bg-violet-950 dark:text-violet-300">
                        Official
                      </span>
                    )}
                    {m.trusted && (
                      <span className="ml-1.5 text-xs text-emerald-700 dark:text-emerald-400" title="Trusted: counts fully toward xRank">
                        ✓ Trusted
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-neutral-500">
                    {m.verified_at === null
                      ? "Waiting for email verification"
                      : m.picks.length
                        ? status(m.picks, m.updated_at)
                        : "No picks yet"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3 text-sm">
                  {/* Your own: open it to keep working on it */}
                  {open && m.kind === "admin" && m.user_id === mine && (
                    <Link href={`/p/${m.token}`} className="text-emerald-700 hover:underline dark:text-emerald-400">
                      Edit
                    </Link>
                  )}
                  {m.picks.length > 0 && (
                    <Link
                      href={`/${league}/admin/seasons/${season.slug}/mock-drafts/${m.id}`}
                      className="text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      View
                    </Link>
                  )}
                  <PersonalMockActions
                    leagueSlug={league}
                    seasonSlug={season.slug}
                    id={m.id}
                    name={m.name}
                    resendable={m.kind === "guest" && !!(m.email || m.phone)}
                    open={open}
                    official={season.official_mock_id === m.id}
                    trustable={m.kind === "guest"}
                    trusted={m.trusted}
                  />
                </span>
              </li>
            </HideWhilePending>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-500">Invite people who aren&apos;t captains to make their own mock draft.</p>
      )}
      {open && <InvitePersonalMock leagueSlug={league} seasonSlug={season.slug} people={people} texting={texting} />}
      <p className="text-xs text-neutral-500">Captain ★ · Admin Ⓐ</p>
    </div>
  );
}
