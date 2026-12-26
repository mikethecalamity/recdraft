import { Icon } from "@/components/icon";
import { nameSortOf } from "@/lib/name-sort";
import { PrintRosters } from "@/components/print-rosters";
import { captainFirstNames } from "@/lib/captain-names";
import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Card, Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { currentSlot, buildPickOrder, draftPool, requiredPlayerCount } from "@/lib/draft";
import { captainContactProblems, loadSeason, loadSeasonData, playerName, seasonDates, seasonProblems } from "@/lib/seasons";
import { displayUrl } from "@/lib/url";
import { ArchiveButton, CancelDraftButton, DeleteSeasonButton, LockButton, PrivacyButton, StartDraftButton } from "../season-controls";
import { StatusBadge } from "../seasons-list";
import { ChampionPicker } from "./champion-picker";
import { ShareBoard } from "./share-board";
import { OfficialMockPicker } from "./official-mock-picker";
import { mockFinished } from "@/lib/sort-data";
import type { MockPick } from "@/lib/mock";
import { SendCaptainLinks } from "@/app/[league]/[season]/captain-links";
import { textingStatus } from "@/lib/sms";
import { createAdminClient } from "@/lib/supabase/server";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]">): Promise<Metadata> {
  return leagueTitle(params, "Manage");
}

export default function SeasonPage({ params }: PageProps<"/[league]/admin/seasons/[season]">) {
  return (
    <Suspense fallback={<Page title="Season">Loading…</Page>}>
      <SeasonDashboard params={params} />
    </Suspense>
  );
}

async function SeasonDashboard({ params }: { params: PageProps<"/[league]/admin/seasons/[season]">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const data = await loadSeasonData(supabase, season);
  const base = `/${league.slug}/admin/seasons/${season.slug}`;

  const problems =
    season.status === "setup"
      ? [
          ...seasonProblems(data),
          ...(await captainContactProblems(
            supabase,
            data.teams.map((t) => t.captain_player_id),
            data.players,
          )),
        ]
      : [];
  const pool = draftPool(data.setup).length;
  const required = requiredPlayerCount(data.setup);
  const realPicks = data.picks.filter((p) => !p.is_locked).length;
  const draftable = data.teams.length * season.rounds - data.picks.filter((p) => p.is_locked).length;
  const onClock =
    season.status === "drafting" && data.teams.every((t) => t.draft_slot)
      ? currentSlot(
          buildPickOrder(data.setup),
          data.picks.map((p) => ({ overall: p.overall, round: p.round, teamId: p.team_id, playerId: p.player_id })),
        )
      : null;
  const teamName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? "";
  const { count: captainMocks } = await createAdminClient()
    .from("mock_drafts")
    .select("id", { count: "exact", head: true })
    .eq("season_id", season.id)
    .not("team_id", "is", null);
  const { data: mock } = await supabase
    .from("mock_drafts")
    .select("updated_at")
    .eq("season_id", season.id)
    .is("team_id", null)
    .maybeSingle<{ updated_at: string }>();
  // Mocks people made: the complete ones can be picked as the official one
  const { data: personal } = await createAdminClient()
    .from("personal_mocks")
    .select("id, name, kind, picks, verified_at")
    .eq("season_id", season.id)
    .returns<{ id: string; name: string; kind: string; picks: MockPick[]; verified_at: string | null }[]>();
  const officialId = (personal ?? []).some((m) => m.id === season.official_mock_id) ? season.official_mock_id! : null;
  const hasOfficial = !!officialId || !!mock;
  const complete = (personal ?? [])
    .filter((m) => m.verified_at !== null && mockFinished(data, m.picks ?? []))
    .map((m) => ({ id: m.id, name: m.name, badge: m.kind === "admin" ? "Ⓐ" : "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // For the Send captain links pop-up (admins only)
  const { data: contactRows } = await createAdminClient()
    .from("player_contacts")
    .select("player_id, phone, email")
    .in(
      "player_id",
      data.teams.map((t) => t.captain_player_id),
    )
    .returns<{ player_id: string; phone: string | null; email: string | null }[]>();
  const contactOf = new Map((contactRows ?? []).map((c) => [c.player_id, c]));
  const texting = await textingStatus();
  const captainContacts = data.teams.map((t) => ({
    teamId: t.id,
    playerId: t.captain_player_id,
    name: playerName(data.players.get(t.captain_player_id)),
    phone: contactOf.get(t.captain_player_id)?.phone ?? null,
    email: contactOf.get(t.captain_player_id)?.email ?? null,
  }));
  const greyLink = "cursor-not-allowed font-medium text-neutral-400 dark:text-neutral-600";
  const link = "font-medium text-emerald-700 hover:underline dark:text-emerald-400";

  return (
    <Page
      title={season.name}
      back={{ href: `/${league.slug}/admin`, label: "League" }}
      actions={
        season.status === "setup" && !season.archived_at ? (
          <PrivacyButton leagueSlug={league.slug} seasonSlug={season.slug} isPrivate={season.is_private} />
        ) : undefined
      }
    >
      {season.link_url && (
        <p className="-mt-4 text-sm">
          <a
            href={season.link_url}
            target="_blank"
            rel="noreferrer"
            className="break-all text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {displayUrl(season.link_url)} ↗
          </a>
        </p>
      )}
      <div className={`${season.link_url ? "-mt-2" : "-mt-4"} flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-neutral-500`}>
        <StatusBadge season={season} />
        {seasonDates(season) && <span>{seasonDates(season)}</span>}
        {season.archived_at && <span>Archived</span>}
        {problems.length ? (
          // The board would be wrong or empty until setup is fixed
          <span className={greyLink} title="Fix the problems below first">
            View draft board ↗
          </span>
        ) : (
          <a href={`/${league.slug}/${season.slug}`} target="_blank" rel="noreferrer" className={link}>
            View draft board ↗
          </a>
        )}
        {!problems.length && <ShareBoard leagueSlug={league.slug} seasonSlug={season.slug} />}
        {/* Private seasons and leagues too: captains get in through their own links */}
        {!season.is_historical &&
          season.status !== "locked" &&
          !season.archived_at &&
          (problems.length ? (
            <span className={greyLink} title="Fix the problems below first">
              Send captain links <Icon name="mail" />
            </span>
          ) : (
            <SendCaptainLinks
              leagueSlug={league.slug}
              seasonSlug={season.slug}
              seasonName={season.name}
              captains={captainContacts}
              teamNames={Object.fromEntries(data.teams.map((t) => [t.id, t.name]))}
              texting={texting}
            />
          ))}
        {data.picks.length > 0 && (
          <a
            href={`/${league.slug}/admin/seasons/${season.slug}/export`}
            className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Export draft ⤓
          </a>
        )}
        {(season.status === "complete" || season.status === "locked") && (
          <PrintRosters
            href={`/${league.slug}/${season.slug}/rosters`}
            embeddable={!league.is_private && !season.is_private}
            className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            title="The teams: captain on top, players by position, no picks or rounds"
          />
        )}
      </div>
      {/* The season's winner, once the draft is final (imported and archived seasons too) */}
      {season.status === "locked" && data.teams.length > 0 && (
        <ChampionPicker
          leagueSlug={league.slug}
          seasonSlug={season.slug}
          teams={data.teams.map((t) => ({ id: t.id, name: t.name }))}
          championId={season.champion_team_id ?? null}
        />
      )}

      <Card title="Draft">
        {season.status === "setup" &&
          (problems.length ? (
            <div className="space-y-2 text-sm">
              <p className="font-medium text-amber-700 dark:text-amber-400">Before the draft can start:</p>
              <ul className="list-disc space-y-1 pl-5 text-neutral-600 dark:text-neutral-300">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">
              ✓ Ready to draft: {season.team_count} teams, {season.rounds} rounds, {pool} players.
            </p>
          ))}

        {season.status === "drafting" && (
          <div className="space-y-3 text-sm">
            <p>
              <span className="font-semibold">{realPicks}</span> of {draftable} picks made
              {onClock && (
                <>
                  {" "}
                  · on the clock: <span className="font-semibold">{teamName(onClock.teamId)}</span> (round {onClock.round})
                </>
              )}
            </p>
            <ol className="grid gap-1 sm:grid-cols-2">
              {data.teams.map((t) => (
                <li key={t.id} className="flex gap-2">
                  <span className="w-6 text-right font-mono text-neutral-500">{t.draft_slot}.</span>
                  <span>{t.name}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {(season.status === "complete" || season.status === "locked") && (
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            {season.status === "locked"
              ? "The draft is locked: picks are final and in each player's draft history."
              : "Every pick is in. Lock the draft to make it final and add it to each player's draft history."}{" "}
            {realPicks} picks made.
          </p>
        )}

        <div className="flex flex-wrap items-start justify-end gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          {season.status === "drafting" && <CancelDraftButton leagueSlug={league.slug} seasonSlug={season.slug} />}
          {season.status === "drafting" &&
            realPicks === 0 &&
            (season.order_mode === "fixed" ? (
              <Link href={`${base}/order`} className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
                Change order
              </Link>
            ) : (
              <StartDraftButton
                leagueSlug={league.slug}
                seasonSlug={season.slug}
                seasonName={season.name}
                orderMode="shuffle"
                label="Reshuffle"
              />
            ))}
          {season.status !== "setup" && !season.archived_at && !season.is_historical && (
            <Link href={`${base}/board`} className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
              Edit board
            </Link>
          )}
          {season.status === "complete" && <CancelDraftButton leagueSlug={league.slug} seasonSlug={season.slug} />}
          {season.status === "complete" && <LockButton leagueSlug={league.slug} seasonSlug={season.slug} locked={false} />}
          {season.status === "locked" && !season.is_historical && !season.archived_at && (
            <LockButton leagueSlug={league.slug} seasonSlug={season.slug} locked />
          )}
          {season.status === "setup" &&
            !season.archived_at &&
            (problems.length ? (
              <span
                className="cursor-not-allowed rounded-lg px-3 py-2 text-sm text-neutral-400 dark:text-neutral-600"
                title="Fix the problems above first"
              >
                Add mock draft
              </span>
            ) : (
              <OfficialMockPicker
                leagueSlug={league.slug}
                seasonSlug={season.slug}
                mocks={complete}
                currentId={officialId}
                hasOfficial={hasOfficial}
              />
            ))}
          {/* After the draft starts, admins can still change the official mock until the season is locked */}
          {(season.status === "drafting" || season.status === "complete") && hasOfficial && !season.archived_at && (
            <OfficialMockPicker leagueSlug={league.slug} seasonSlug={season.slug} mocks={complete} currentId={officialId} hasOfficial />
          )}
          {season.status === "setup" && !season.archived_at && (
            <StartDraftButton
              leagueSlug={league.slug}
              seasonSlug={season.slug}
              seasonName={season.name}
              orderMode={season.order_mode}
              problem={problems[0]}
            />
          )}
          {(season.status === "complete" || season.status === "locked") && !season.is_historical && (
            <ArchiveButton leagueSlug={league.slug} seasonSlug={season.slug} archived={!!season.archived_at} status={season.status} />
          )}
          {!season.archived_at && (
            <DeleteSeasonButton
              leagueSlug={league.slug}
              seasonSlug={season.slug}
              seasonId={season.id}
              seasonName={season.name}
              status={season.status}
              backToLeague
            />
          )}
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile href={`${base}/settings`} title="Draft settings">
          {season.team_count} teams · {season.rounds} rounds · {season.format === "snake" ? "Snake" : "Linear"}
          {season.reverse_final_round && " · final round reversed"}
        </Tile>
        <Tile href={`${base}/roster`} title="Roster">
          {pool} of {season.count_mode === "exact" ? "" : "at least "}
          {required} players checked in
        </Tile>
        <Tile href={`${base}/captains`} title="Captains">
          {data.teams.length} of {season.team_count}
          {data.teams.length > 0 &&
            `: ${captainFirstNames(
              data.teams.map((t) => data.players.get(t.captain_player_id) ?? { first_name: "", last_name: "" }),
              nameSortOf(league),
            ).join(", ")}`}
        </Tile>
        <Tile href={`${base}/mock-drafts`} title="Mock drafts">
          {officialId
            ? `Official: ${personal!.find((m) => m.id === officialId)!.name}`
            : mock
              ? "Official mock made"
              : "No official mock yet"}{" "}
          · {captainMocks ?? 0} of {data.teams.length} captains made their own
        </Tile>
      </div>
    </Page>
  );
}

function Tile({ href, title, children }: { href: string; title: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="block rounded-xl border border-neutral-200 p-4 transition hover:border-emerald-500 dark:border-neutral-800"
    >
      <span className="font-semibold">{title}</span>
      <span className="mt-1 block text-sm text-neutral-500">{children}</span>
    </Link>
  );
}
