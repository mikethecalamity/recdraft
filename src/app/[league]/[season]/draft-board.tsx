"use client";

import { SoundButton, usePickSound } from "@/components/pick-sound";
import { FullscreenButton } from "@/components/fullscreen-button";
import { useKeepAwake } from "@/lib/keep-awake";
import { PrintRosters } from "@/components/print-rosters";
import { pathForTab, type LinkableTab } from "@/lib/board-tabs";
import { Trophy, WithTrophies } from "@/components/trophy";
import { PickStatsList } from "@/components/pick-stats";
import { pickStats } from "@/lib/pick-stats";
import { CopyIcon } from "@/components/copy-icon";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type { BoardCell } from "@/lib/board";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { initials, photoUrl } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { displayUrl } from "@/lib/url";
import { guestMockExists, guestMockStatus, logMockView, makePick, renameTeam, startGuestMock, undoLastPick } from "./actions";
import { openMyOwnMock } from "../admin/seasons/actions";
import { ListToggle, MyListView, TeamSummary, useMyList, type MyList } from "./captain";
import { CaptainLinks } from "./captain-links";
import { CaptainGuide, CaptainGuideLink } from "./captain-guide";
import { ScrollRow } from "@/components/scroll-row";
import { LockPrompt } from "./lock-prompt";
import { AdminTrades } from "./trades";
import { DraftClock } from "./clock";
import { CaptainMock } from "./captain-mock";
import { PendingDeal } from "./pending-deal";
import { SponsorStrip } from "@/components/sponsor-strip";
import { uid } from "@/lib/uid";
import { comparePlayers, defaultSort, expectedSpots, sortChoices, useLikely, useRememberedSort, type PlayerSort } from "./player-order";

type Tab = "summary" | "board" | "mock" | "mymock" | "teams" | "available" | "queue";

/** Everyone currently on a team: draft picks (after trades), plus the captain. */
function teamMembers(data: BoardData, teamId: string): string[] {
  const teamOf = new Map<string, string>();
  for (const c of data.board?.grid.flat() ?? []) if (c.playerId) teamOf.set(c.playerId, c.teamId);
  for (const [pid, tid] of Object.entries(data.currentTeam)) teamOf.set(pid, tid);
  const captain = data.teams.find((t) => t.id === teamId)?.captainId;
  const ids = [...teamOf].filter(([, tid]) => tid === teamId).map(([pid]) => pid);
  return captain && !ids.includes(captain) ? [captain, ...ids] : ids;
}

/** Every spot in this team's column is filled. */
function teamFull(data: BoardData, teamId: string): boolean {
  if (!data.board || data.preview) return false;
  return data.board.grid.every((row) => row.every((c) => c.teamId !== teamId || !!c.playerId));
}

/** "Package deal with Casey Brooks": package deals go with their team's captain. */
function dealTitle(data: BoardData, teamId: string | undefined): string {
  const captain = data.teams.find((t) => t.id === teamId)?.captainId;
  const name = captain ? data.players[captain]?.name : undefined;
  return name ? `Package deal with ${name}` : "Package deal";
}

/** Public draft board: live grid, team rosters, available players and player cards. */
export function DraftBoard({
  data: served,
  askToSendLinks = false,
  initialTab,
  basePath,
}: {
  data: BoardData;
  askToSendLinks?: boolean;
  /** From the address (/season/teams, ?tab=mock from a guest mock link) */
  initialTab?: LinkableTab;
  /** The board's address without a tab (/league/season or /b/<token>): switching tabs updates it, so a copied link opens the same tab */
  basePath?: string;
}) {
  // A pick shows on the board the moment it's tapped; the server's answer then takes over (or, if it
  // fails, the board goes back and says why)
  const [pendingPick, showPending] = useOptimistic<string | null, string>(null, (_, id) => id);
  const [, startPick] = useTransition();
  const [pickError, setPickError] = useState<string | null>(null);
  // A pick the server has saved, shown as made until the reloaded board (a newer version) has it
  const [held, setHeld] = useState<{ playerId: string; version: string } | null>(null);
  const router = useRouter();
  const data = useMemo(
    () =>
      pendingPick
        ? withPendingPick(served, pendingPick)
        : held && held.version === served.version
          ? withPendingPick(served, held.playerId, true)
          : served,
    [served, pendingPick, held],
  );
  // While this screen's own pick is on its way, live updates about it don't need a reload (its answer brings one)
  const picking = useRef(false);
  const draft = (playerId: string) => {
    // The pick this screen is showing; the server turns the tap down if that pick has just been made
    const saw = served.board?.onClock?.overall ?? null;
    setPickError(null);
    picking.current = true;
    startPick(async () => {
      showPending(playerId);
      try {
        const r = await makePick(served.league.slug, served.season.slug, playerId, saw);
        if (r.error) {
          setPickError(r.error);
          router.refresh();
        } else {
          // Saved: show it as made right away, and bring in the new board (next team on the clock, any auto-picks)
          setHeld({ playerId, version: served.version });
          router.refresh();
          setTimeout(() => setHeld((h) => (h?.playerId === playerId ? null : h)), 10_000);
        }
      } catch {
        // No answer (offline, or the connection dropped): keep the board up and say so; the pick goes back
        setPickError(
          navigator.onLine
            ? "Couldn't reach RecDraft. Your pick wasn't saved. Check your connection and try again."
            : "You're offline. Your pick wasn't saved.",
        );
      } finally {
        setTimeout(() => (picking.current = false), 800);
      }
    });
  };
  const { board, players, positions, teams, season, league, preview } = data;
  // Captains: once their team is full, a Summary tab comes first (and opens)
  const myTeam = data.viewer.captainOf[0] ?? null;
  const mineFull = !!myTeam && teamFull(data, myTeam);
  const usable = (t?: LinkableTab) => !!t && (t === "mock" ? !!data.mock : t === "board" ? !!board : true);
  const [tab, setTab] = useState<Tab>(usable(initialTab) ? initialTab! : mineFull ? "summary" : board ? "board" : "available");
  // Keep the address in step with the tab (/season/teams), so copying it shares that tab
  useEffect(() => {
    if (!basePath) return;
    const path = pathForTab(tab);
    const want = path && path !== "board" ? `${basePath}/${path}` : basePath;
    if (window.location.pathname !== want) window.history.replaceState(window.history.state, "", want);
  }, [tab, basePath]);
  // Activity log: opening a mock draft tab (the official one, or a captain's own)
  useEffect(() => {
    if (tab === "mock" || tab === "mymock") void logMockView(league.slug, season.slug, tab === "mock" ? "league" : "own").catch(() => {});
  }, [tab, league.slug, season.slug]);
  const [wasFull, setWasFull] = useState(mineFull);
  if (mineFull !== wasFull) {
    setWasFull(mineFull);
    if (mineFull) setTab("summary"); // their last pick just went in
  }
  // Captains: their queue gets its own tab, last
  const queueTab = data.viewer.captainOf.length > 0 && season.status !== "locked" && !season.archived;
  const tabs: Tab[] = [
    ...(mineFull ? (["summary"] as Tab[]) : []),
    ...(board
      ? (["board", ...(data.mock ? ["mock"] : []), ...(data.captainMock ? ["mymock"] : []), "teams", "available"] as Tab[])
      : (["available"] as Tab[])),
    ...(queueTab ? (["queue"] as Tab[]) : []),
  ];
  const [openPlayer, setOpenPlayer] = useState<string | null>(null);
  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const colorOf = (playerId: string | null) => (playerId ? positionById.get(players[playerId]?.positionId ?? "")?.color : undefined);

  // Private seasons don't send live updates to non-admins: check every few seconds while drafting
  // While drafting: a quick "anything changed?" check every few seconds (live updates usually arrive first);
  // otherwise a full reload every 15s (private) or 30s as a safety net
  const drafting = season.status === "drafting";
  // Changes are pushed the moment they happen; the timer is only a safety net in case a message is missed
  // Signed-in screens (captains, admins) each build their own board, so they spread out a little; everyone else
  // shares one cached board and can reload straight away
  useLiveRefresh(
    season.id,
    drafting ? 20_000 : data.poll ? 30_000 : 60_000,
    drafting,
    served.version,
    picking,
    data.viewer.signedIn ? SPREAD_MS : 0,
  );
  // Live draft: a dot by each team shows whether its captain has the board open
  // While the draft is live, screens stay on (a board on a TV, a captain waiting for their turn)
  useKeepAwake(drafting && !preview);
  const online = useCaptainPresence(season.id, data.viewer.captainOf, season.status === "drafting");
  // Captains only: their private priority list
  const myList = useMyList(data);
  // Admins: "Send login links to captains?" (right after starting, or from the admin bar)
  const [linksOpen, setLinksOpen] = useState(askToSendLinks && !!data.captainContacts);
  // Admins: when the board fills up, offer to lock the results ("Not now" hides it until the page reloads)
  const [lockDismissed, setLockDismissed] = useState(false);
  const askToLock = data.viewer.isAdmin && season.status === "complete" && !season.archived && !lockDismissed && !linksOpen;
  const closeLinks = () => {
    setLinksOpen(false);
    if (askToSendLinks) window.history.replaceState(null, "", window.location.pathname);
  };

  // Picking: the captain on the clock, or any admin, can draft from the board
  const clock = !preview && season.status === "drafting" ? board?.onClock : null;
  // While the timer is paused only admins can pick
  const paused = !!data.clock.pausedMs || data.clock.held;
  const canPick = !!clock && !data.pendingDeal && (data.viewer.isAdmin || (!paused && data.viewer.captainOf.includes(clock.teamId)));
  const pick: PickContext = {
    canPick,
    teamName: clock ? (teamById.get(clock.teamId)?.name ?? "") : "",
    pickable: new Set(data.pickable),
    draft,
  };

  const last = board?.recent[0];
  // Draft-night sounds: a fanfare per pick on the board; captains hear a pop for their own
  const captainView = data.viewer.captainOf.length > 0 && !data.viewer.isAdmin;
  const sound = usePickSound({
    captain: captainView,
    // How many picks are in: goes up with each new pick, whatever spot it fills (package deals land out of order)
    lastPick: board?.made ?? 0,
    myPicks: board?.recent.filter((c) => data.viewer.captainOf.includes(c.teamId)).length ?? 0,
    myTurn: !!clock && data.viewer.captainOf.includes(clock.teamId),
    live: !preview && (season.status === "drafting" || season.status === "complete"),
  });
  const onClockTeam = board?.onClock ? teamById.get(board.onClock.teamId) : undefined;
  // Computers: the sound bell and full screen, in a row above the right-hand lines (phones have the bell up top)
  const cornerButtons = (
    <div className="mb-1 hidden items-center justify-end gap-2 sm:flex">
      {season.status === "drafting" && !preview && <SoundButton captain={captainView} {...sound} />}
      <FullscreenButton className="hidden h-9 w-9 md:flex" />
    </div>
  );

  return (
    <main className="relative mx-auto w-full max-w-[1800px] space-y-4 px-3 py-4 sm:px-6">
      <PendingDeal data={data} />
      {league.logoUrl && (
        // Washed-out league logo behind every tab
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 -z-10 bg-contain bg-center bg-no-repeat opacity-[0.07] grayscale-[30%] dark:opacity-[0.09]"
          style={{ backgroundImage: `url(${league.logoUrl})`, backgroundSize: "min(70vw, 70vh)" }}
        />
      )}
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            {data.viewer.isAdmin ? (
              // Same back link as the admin pages
              <a href={`/${league.slug}/admin/seasons/${season.slug}`} className="text-sm text-neutral-500 hover:underline">
                ← Season
              </a>
            ) : (
              // Back to the league's seasons (its homepage link is there)
              <a href={`/${league.slug}`} className="text-sm text-neutral-500 hover:underline">
                ← {league.name}
              </a>
            )}
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {season.name}
              {season.status === "drafting" && (
                <span className="animate-pulse rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">LIVE</span>
              )}
            </h1>
            <p className="text-sm text-neutral-500">
              {season.dates}
              {season.linkUrl && (
                <>
                  {season.dates && " · "}
                  <a
                    href={season.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {displayUrl(season.linkUrl)} ↗
                  </a>
                </>
              )}
              {/* Team list as an image (no picks or rounds), once every pick is in */}
              {(season.status === "complete" || season.status === "locked") && !data.viaShareLink && (
                <>
                  {(season.dates || season.linkUrl) && " · "}
                  <PrintRosters
                    href={`/${league.slug}/${season.slug}/rosters`}
                    embeddable={!data.isPrivate}
                    className="text-emerald-700 hover:underline dark:text-emerald-400"
                  />
                </>
              )}
            </p>
          </div>
        </div>
        {/* Phones: timer in the top-right corner next to the season name; wider screens: top middle */}
        <div className="col-start-2 row-start-1 flex items-center gap-2 justify-self-end sm:col-start-auto sm:row-start-auto sm:justify-self-center">
          {/* Captains: the guide video is always a tap away (even after "Don't show this again") */}
          {/* Phones while the draft is live: the sound bell takes the guide button's corner */}
          {season.status === "drafting" && !preview && (
            <div className="sm:hidden">
              <SoundButton captain={captainView} {...sound} />
            </div>
          )}
          {data.viewer.captainOf.length > 0 && !data.viewer.isAdmin && !season.archived && (
            <span className={season.status === "drafting" ? "hidden sm:inline-flex" : ""}>
              <CaptainGuideLink />
            </span>
          )}
          <DraftClock data={data} />
        </div>
        {preview && (
          <div className="col-span-2 text-sm text-neutral-500 sm:col-span-1 sm:justify-self-end sm:text-right">
            {cornerButtons}
            <p className="font-medium text-neutral-800 dark:text-neutral-200">The draft hasn&apos;t started yet</p>
            <p>
              {teams.length} teams · {Object.keys(players).length} players
            </p>
          </div>
        )}
        {board && !preview && (
          <div className="col-span-2 text-sm sm:col-span-1 sm:justify-self-end sm:text-right">
            {cornerButtons}
            {onClockTeam ? (
              <p>
                On the clock: <span className="font-bold">{onClockTeam.name}</span>{" "}
                <span className="text-neutral-500">
                  (round {board.onClock!.round}, pick {board.onClock!.overall})
                </span>
              </p>
            ) : (
              <p className="flex items-center gap-2 font-semibold text-emerald-700 sm:justify-end dark:text-emerald-400">
                {season.status === "locked" ? "🔒 Results locked" : "Draft complete"}
                {data.viewer.isAdmin && season.status === "complete" && !season.archived && (
                  <button
                    type="button"
                    onClick={() => setLockDismissed(false)}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    🔒 Lock results
                  </button>
                )}
              </p>
            )}
            {last && (
              <p className="text-neutral-500">
                Last pick: <span className="font-medium text-neutral-800 dark:text-neutral-200">{players[last.playerId!]?.name}</span> to{" "}
                {teamById.get(last.teamId)?.name}
              </p>
            )}
            <p className="text-neutral-500">
              {board.made} of {board.total} picks
            </p>
          </div>
        )}
      </header>

      <ViewerBanner data={data} canPick={canPick} myList={myList} draft={draft} onSendLinks={() => setLinksOpen(true)} />
      {pickError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {pickError}
        </p>
      )}
      {linksOpen && (
        <CaptainLinks
          leagueSlug={league.slug}
          seasonSlug={season.slug}
          seasonName={season.name}
          captains={data.captainContacts ?? []}
          teamNames={Object.fromEntries(teams.map((t) => [t.id, t.name]))}
          texting={data.texting}
          onClose={closeLinks}
        />
      )}
      {/* Captains (not admins): offered the captain guide video until they say don't show it again */}
      {data.viewer.captainOf.length > 0 && !data.viewer.isAdmin && !season.archived && <CaptainGuide />}
      {data.viewer.isAdmin && season.status === "complete" && <AdminTrades data={data} />}
      {askToLock && (
        <LockPrompt
          leagueSlug={league.slug}
          seasonSlug={season.slug}
          openTrades={(data.trades ?? []).filter((t) => t.status === "proposed" || t.status === "accepted").length}
          onClose={() => setLockDismissed(true)}
        />
      )}

      {season.status === "setup" && !season.archived && data.teams.length > 0 && (
        <MakeMockButton data={data} openMine={() => setTab("mymock")} />
      )}
      {data.isPrivate && data.viewer.isAdmin && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          This season is private: only admins, its captains and people you send the board link to can see it.
        </p>
      )}
      <ScrollRow
        className="flex gap-1 overflow-x-auto rounded-lg bg-neutral-100 p-1 text-sm font-medium dark:bg-neutral-900 sm:w-fit"
        role="tablist"
      >
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 transition sm:flex-none sm:px-4 ${
              tab === t ? "bg-white shadow-sm dark:bg-neutral-800" : "text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            }`}
          >
            {
              {
                summary: "Summary",
                board: data.mock || data.captainMock ? "Draft board" : "Board",
                mock: "Mock draft",
                mymock: "My mock draft",
                teams: "Teams",
                queue: "Queue",
                available:
                  season.status === "locked"
                    ? "Players"
                    : `Players (${
                        // Captains don't count other captains or package deals as available
                        data.viewer.captainOf.length && !data.viewer.isAdmin
                          ? data.available.filter((id) => !data.locked.some((l) => l.playerId === id)).length
                          : data.available.length
                      } left)`,
              }[t]
            }
          </button>
        ))}
      </ScrollRow>

      {tab === "mymock" && data.captainMock && <CaptainMock leagueSlug={league.slug} seasonSlug={season.slug} mock={data.captainMock} />}
      {tab === "mock" && data.mock && (
        <>
          <p className="rounded-lg bg-violet-50 px-4 py-2 text-sm text-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
            Mock draft from the league admins, updated{" "}
            {new Date(data.mock.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}. Just a guess: the real order is
            set when the draft starts.
          </p>
          <Grid board={data.mock.board} data={data} colorOf={colorOf} onOpen={setOpenPlayer} preview={false} />
        </>
      )}
      {preview && tab === "board" && (
        <p className="rounded-lg bg-neutral-100 px-4 py-2 text-sm text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
          Preview: the draft order is set when the draft starts, and picks will fill in live here.
        </p>
      )}
      {!board && (
        <p className="rounded-lg bg-neutral-100 px-4 py-3 text-sm text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
          Teams haven&apos;t been set up yet.
        </p>
      )}

      {tab === "board" && board && (
        <>
          <Grid
            board={board}
            data={data}
            colorOf={colorOf}
            onOpen={setOpenPlayer}
            preview={preview}
            online={season.status === "drafting" ? online : undefined}
          />
          <UndraftedStrip data={data} onOpen={setOpenPlayer} pick={pick} myList={myList} />
          <TradeHistory data={data} onOpen={setOpenPlayer} />
        </>
      )}
      {tab === "summary" && myTeam && (
        <TeamSummary
          data={data}
          teamId={myTeam}
          members={teamMembers(data, myTeam)}
          title={<TeamName data={data} team={teams.find((t) => t.id === myTeam)!} className="inline-flex" />}
        />
      )}
      {tab === "teams" && <Teams data={data} colorOf={colorOf} onOpen={setOpenPlayer} />}
      {tab === "available" && <Players data={data} colorOf={colorOf} onOpen={setOpenPlayer} pick={pick} myList={myList} />}
      {tab === "queue" && myList && <QueueTab data={data} list={myList} colorOf={colorOf} onOpen={setOpenPlayer} />}

      {positions.length > 0 && (
        <footer className="flex flex-wrap gap-4 pt-2 text-xs text-neutral-500">
          {positions.map((p) => (
            <span key={p.id} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: p.color }} aria-hidden />
              {p.name}
            </span>
          ))}
          <span>★ Captain</span>
          <span>🔗 Package deal</span>
        </footer>
      )}

      <SponsorStrip sponsors={data.sponsors} />

      {openPlayer && players[openPlayer] && (
        <PlayerCard player={players[openPlayer]} data={data} pick={pick} onClose={() => setOpenPlayer(null)} />
      )}
    </main>
  );
}

/** Refreshes the page data whenever a pick, team or the season changes. */
/**
 * Which captains have the board open right now (Supabase Realtime presence).
 * Captains announce their team(s) while the page is open; everyone listens.
 */
function useCaptainPresence(seasonId: string, myTeams: string[], live: boolean): Set<string> {
  const [online, setOnline] = useState<Set<string>>(new Set());
  const teamsKey = myTeams.join(",");
  useEffect(() => {
    if (!live) return;
    const supabase = createClient();
    const channel = supabase.channel(`presence:${seasonId}`, { config: { presence: { key: uid() } } });
    channel
      .on("presence", { event: "sync" }, () => {
        const teams = new Set<string>();
        for (const metas of Object.values(channel.presenceState<{ teams?: string[] }>())) {
          for (const m of metas) for (const t of m.teams ?? []) teams.add(t);
        }
        setOnline((prev) => (prev.size === teams.size && [...teams].every((t) => prev.has(t)) ? prev : teams));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && teamsKey) await channel.track({ teams: teamsKey.split(",") });
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [seasonId, teamsKey, live]);
  return live ? online : new Set();
}

/** When a request gets no answer (offline, or the connection dropped) */
const NO_CONNECTION = "Couldn't reach RecDraft. Nothing was saved. Check your connection and try again.";

/** Screens spread their reloads over this long, so they don't all hit the server at once */
const SPREAD_MS = 600;

function useLiveRefresh(
  seasonId: string,
  everyMs: number,
  fingerprint: boolean,
  version: string,
  picking: { readonly current: boolean },
  spreadMs: number,
) {
  const router = useRouter();
  // The fingerprint of what's on screen (each render from the server brings a new one)
  const shown = useRef(version);
  useEffect(() => {
    shown.current = version;
  }, [version]);
  useEffect(() => {
    let reload: ReturnType<typeof setTimeout> | null = null;
    let soon: ReturnType<typeof setTimeout> | null = null;
    let lastRun = 0;
    let askedFor = "";
    let askedAt = 0;
    let failedAt = 0;
    // A pick sets off a burst of changes (the pick, the clock, forced picks): wait a moment so it's one reload,
    // and leave at least 0.7s between reloads so a busy draft doesn't stack them up. Each screen also waits
    // a random extra moment, so a room full of screens doesn't reload in the same instant.
    const refresh = () => {
      if (reload) clearTimeout(reload);
      const wait = Math.max(150, 700 - (Date.now() - lastRun)) + Math.random() * spreadMs;
      reload = setTimeout(() => {
        // Offline, a reload would replace the board with the browser's offline page: wait for "online"
        if (!navigator.onLine) return;
        lastRun = Date.now();
        router.refresh();
      }, wait);
    };
    // While drafting: a tiny "what's the latest?" check, and a reload only if the screen is behind. Most
    // live updates after a captain's own pick are already on their screen, so this skips those reloads
    // (and the pick button never waits behind one).
    // `at` names the change that was announced: every screen asks the same address for it, so the answer is
    // worked out once and shared. Without one (the safety-net timer), screens share a 10-second answer.
    let lastAt = 0;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let follow: ReturnType<typeof setTimeout> | null = null;
    const check = async (at?: number, followUp = false): Promise<void> => {
      if (document.visibilityState !== "visible") return;
      // Offline: nothing to ask (and reloading would swap the board for the browser's offline page); the
      // "online" event checks again
      if (!navigator.onLine) return;
      // This screen's own pick is landing: look again once it has
      if (picking.current) {
        if (soon) clearTimeout(soon);
        soon = setTimeout(() => void check(at, followUp), 500);
        return;
      }
      try {
        // The follow-up check asks a different address, so it gets a fresh answer (shared again by everyone)
        const key = at ? `at=${at}${followUp ? "&n=2" : ""}` : `b=${Math.floor(Date.now() / 10_000)}`;
        const res = await fetch(`/api/board-version?season=${seasonId}&${key}`);
        if (!res.ok) throw new Error(String(res.status));
        const { v } = (await res.json()) as { v: string };
        if (!v || v === shown.current) return;
        // Already asked for this one: give that reload a few seconds to land
        if (v === askedFor && Date.now() - askedAt < 6_000) return;
        askedFor = v;
        askedAt = Date.now();
        refresh();
      } catch {
        // No answer (the server or database is slow): ask again shortly; reload now and then to be safe
        if (!navigator.onLine) return;
        if (retry) clearTimeout(retry);
        retry = setTimeout(() => void check(at, followUp), 2_000 + Math.random() * 1_000);
        if (Date.now() - failedAt > 15_000) {
          failedAt = Date.now();
          refresh();
        }
      }
    };
    const changed = (at?: number) => {
      if (!fingerprint) return refresh();
      if (at) lastAt = Math.max(lastAt, at);
      if (soon) clearTimeout(soon);
      // A burst of changes (pick, clock, forced picks) becomes one check, spread out across screens
      soon = setTimeout(() => void check(at ? lastAt : undefined), 150 + Math.random() * spreadMs);
      // And one more a few seconds later, in case the first answer came before everything had landed
      if (at) {
        if (follow) clearTimeout(follow);
        follow = setTimeout(() => void check(lastAt, true), 2_500 + Math.random() * spreadMs);
      }
    };
    // The database announces each change to this season (see the board_changed trigger): one short message
    // to every screen, instead of every screen listening to the tables
    const supabase = createClient();
    const channel = supabase
      .channel(`board:${seasonId}`)
      .on("broadcast", { event: "changed" }, (msg) => changed(Number((msg.payload as { at?: number } | undefined)?.at) || undefined))
      .subscribe();
    // Catch up after a phone wakes up or a tab comes back, and check every so often as a safety net
    if (fingerprint) void check();
    const onVisible = () => document.visibilityState === "visible" && changed();
    document.addEventListener("visibilitychange", onVisible);
    // Back online: catch up
    const onOnline = () => changed();
    window.addEventListener("online", onOnline);
    const poll = setInterval(() => (fingerprint ? void check() : document.visibilityState === "visible" && refresh()), everyMs);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(channel);
      if (reload) clearTimeout(reload);
      if (soon) clearTimeout(soon);
      if (retry) clearTimeout(retry);
      if (follow) clearTimeout(follow);
    };
  }, [seasonId, router, everyMs, fingerprint, picking, spreadMs]);
}

/**
 * The board as it will look once a pick that's on its way to the server lands: the player in the
 * on-the-clock cell (pulsing until it's confirmed), off the available list, and the next spot on the clock.
 */
/** `saved`: the server has it (shown as made, no longer pulsing) */
function withPendingPick(data: BoardData, playerId: string, saved = false): BoardData {
  const board = data.board;
  const slot = board?.onClock;
  if (!board || !slot || slot.playerId) return data;
  const filled = { ...slot, playerId, onClock: false, pending: !saved };
  const next = board.grid
    .flat()
    .filter((c) => c.overall > slot.overall && !c.playerId && !c.marker)
    .sort((a, b) => a.overall - b.overall)[0];
  const grid = board.grid.map((row) =>
    row.map((c) => (c.overall === slot.overall ? filled : next && c.overall === next.overall ? { ...c, onClock: true } : c)),
  );
  return {
    ...data,
    board: { ...board, grid, onClock: next ? { ...next, onClock: true } : null, made: board.made + 1, recent: [filled, ...board.recent] },
    currentTeam: { ...data.currentTeam, [playerId]: slot.teamId },
    available: data.available.filter((id) => id !== playerId),
    // Nobody picks again until the server says this one is in
    pickable: [],
  };
}

type ColorOf = (playerId: string | null) => string | undefined;

function Grid({
  board,
  data,
  colorOf,
  onOpen,
  preview,
  online,
}: {
  board: NonNullable<BoardData["board"]>;
  data: BoardData;
  colorOf: ColorOf;
  onOpen: (id: string) => void;
  preview: boolean;
  /** Live draft: teams whose captain has the board open */
  online?: Set<string>;
}) {
  const teamById = new Map(data.teams.map((t) => [t.id, t]));
  return (
    <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
      <table className="w-full min-w-max border-separate border-spacing-1 lg:min-w-0 lg:table-fixed">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 w-10 bg-white dark:bg-neutral-950" />
            {board.teamOrder.map((id, i) => {
              const team = teamById.get(id)!;
              if (preview) {
                // No draft order yet: columns aren't anyone's until it's set
                return (
                  <th key={id} className="min-w-[8.5rem] px-1 pb-1 text-left align-bottom">
                    <span className="block text-sm font-bold text-neutral-400 lg:text-base">Team {i + 1}</span>
                  </th>
                );
              }
              return (
                <th key={id} className="min-w-[8.5rem] px-1 pb-1 text-left align-bottom">
                  <span className="block text-xs font-normal text-neutral-500">
                    {preview ? "\u00a0" : `#${board.teamOrder.indexOf(id) + 1}`}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5">
                    {online && (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${online.has(id) ? "bg-emerald-500" : "border border-neutral-400 dark:border-neutral-600"}`}
                        title={online.has(id) ? "Captain is connected" : "Captain isn't connected"}
                        aria-label={online.has(id) ? "Captain connected" : "Captain not connected"}
                      />
                    )}
                    <span className="min-w-0">
                      <TeamName data={data} team={team} className="text-sm font-bold lg:text-base" />
                    </span>
                  </span>
                </th>
              );
            })}
            <th className="w-5" aria-hidden />
          </tr>
        </thead>
        <tbody>
          {board.grid.map((row, r) => (
            <tr key={r}>
              <th className="sticky left-0 z-10 bg-white pr-1 text-right text-xs font-medium text-neutral-500 dark:bg-neutral-950">
                R{r + 1}
              </th>
              {row.map((cell) => (
                <td key={cell.overall} className="p-0 align-top">
                  <Cell
                    cell={cell}
                    player={cell.playerId ? data.players[cell.playerId] : undefined}
                    color={colorOf(cell.playerId)}
                    position={
                      cell.playerId ? data.positions.find((p) => p.id === data.players[cell.playerId!]?.positionId)?.name : undefined
                    }
                    traded={!!cell.playerId && !!data.currentTeam[cell.playerId] && data.currentTeam[cell.playerId] !== cell.teamId}
                    onOpen={onOpen}
                    preview={preview}
                    dealWith={dealTitle(data, cell.teamId)}
                  />
                </td>
              ))}
              <td
                className="w-5 text-center align-middle text-sm text-neutral-400 dark:text-neutral-600"
                title={row[0].overall < row[row.length - 1].overall ? "Picks go left to right" : "Picks go right to left"}
              >
                {preview ? "" : row[0].overall < row[row.length - 1].overall ? "→" : "←"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  cell,
  player,
  color,
  position,
  traded,
  onOpen,
  preview,
  dealWith,
}: {
  /** Tooltip for a package deal ("Package deal with …") */
  dealWith: string;
  cell: BoardCell;
  player?: BoardPlayer;
  color?: string;
  position?: string;
  traded: boolean;
  onOpen: (id: string) => void;
  preview: boolean;
}) {
  const onClock = cell.onClock && !preview;
  if (!player) {
    return (
      <div
        className={`flex h-14 items-center justify-center rounded-md border text-xs lg:h-16 ${
          onClock
            ? "animate-pulse border-2 border-emerald-500 bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
            : "border-dashed border-neutral-200 text-neutral-300 dark:border-neutral-800 dark:text-neutral-700"
        }`}
      >
        {onClock ? "On the clock" : preview ? "" : `#${cell.overall}`}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(player.id)}
      className={`relative flex h-14 w-full flex-col justify-center rounded-md border border-neutral-200 px-2 text-left transition hover:brightness-110 dark:border-neutral-800 lg:h-16 ${
        cell.marker === "captain" ? "ring-2 ring-inset ring-amber-500" : ""
      } ${cell.pending ? "animate-pulse opacity-70" : ""}`}
      style={color ? { backgroundColor: `${color}2e`, borderLeft: `4px solid ${color}` } : undefined}
    >
      {/* Top-right corner: ★ captain / 🔗 package deal, otherwise the pick number. Captains get a gold ring like the star. */}
      <span className="absolute right-1 top-0.5 flex items-center gap-1 text-[11px] leading-tight">
        {cell.marker ? (
          <span title={cell.marker === "captain" ? "Captain" : dealWith} className="text-xs">
            {cell.marker === "captain" ? <span className="text-amber-500">★</span> : "🔗"}
          </span>
        ) : (
          <>
            {player.partner ? (
              <span title={`Package deal with ${player.partner}`} className="text-xs">
                🔗
              </span>
            ) : (
              <span className="text-neutral-500">#{cell.overall}</span>
            )}
          </>
        )}
      </span>
      <span className="truncate pr-8 text-sm font-semibold leading-tight lg:text-base">{player.name}</span>
      <span className="truncate text-[11px] text-neutral-500">
        {position}
        {traded && `${position ? " · " : ""}traded`}
      </span>
    </button>
  );
}

type BoardTeam = BoardData["teams"][number];

/** 2025 Fall · R3 (#9) · Ballers 🏆 · Casey Brooks (🏆, drawn as the trophy icon: that team won the season) */
function HistoryLine({ h }: { h: BoardPlayer["history"][number] }) {
  const team = h.team && h.champion ? `${h.team} 🏆` : h.team;
  const parts = [h.round ? `R${h.round}${h.overall ? ` (#${h.overall})` : ""}` : "—", team, h.captain].filter(Boolean);
  return (
    <>
      <span className="font-medium">{h.season}</span>
      <span className="text-neutral-500"> · </span>
      <WithTrophies text={parts.join(" · ")} />
      {h.wasCaptain && (
        <span className="ml-1 text-amber-500" title="Captain">
          ★
        </span>
      )}
      {h.partner && (
        <span className="ml-1" title={`Package deal with ${h.partner}`}>
          🔗
        </span>
      )}
    </>
  );
}

const statsOf = (p: BoardPlayer) =>
  pickStats(
    p.history.map((h) => ({ season: h.season, round: h.round, overall: h.overall, wasCaptain: h.wasCaptain, hasPartner: !!h.partner })),
  );

/** Team name; admins and the team's own captain can click it to rename (blank = default name). */
function TeamName({ data, team, className }: { data: BoardData; team: BoardTeam; className: string }) {
  // Before lock: admins and the team's captain. After lock (until archived): the captain only;
  // admins rename teams on the season's Captains page
  const isCaptain = data.viewer.captainOf.includes(team.id);
  const canEdit = !data.season.archived && (data.season.status === "locked" ? isCaptain : data.viewer.isAdmin || isCaptain);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(team.customName);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const cancelled = useRef(false);

  if (!canEdit) {
    const champion = data.season.championTeamId === team.id;
    return (
      <span className={`flex min-w-0 items-center gap-1 ${className}`} title={champion ? `${team.name}: season champion` : team.name}>
        <span className="truncate">{team.name}</span>
        {champion && <Trophy />}
      </span>
    );
  }
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(team.customName);
          setError(null);
          cancelled.current = false;
          setEditing(true);
        }}
        title="Rename team"
        className={`group flex max-w-full items-center gap-1 text-left ${className}`}
      >
        <span className="truncate">{team.name}</span>
        {data.season.championTeamId === team.id && <Trophy />}
        <span aria-hidden className="text-xs font-normal text-neutral-400 group-hover:text-emerald-600">
          ✎
        </span>
      </button>
    );
  }
  const save = () => {
    if (cancelled.current || value.trim() === team.customName) return setEditing(false);
    start(async () => {
      const r = await renameTeam(data.league.slug, data.season.slug, team.id, value).catch(() => ({ error: NO_CONNECTION }));
      if (r.error) return setError(r.error);
      setEditing(false);
      router.refresh();
    });
  };
  return (
    <span className="block">
      <input
        autoFocus
        value={value}
        maxLength={40}
        disabled={pending}
        placeholder={team.defaultName}
        aria-label="Team name"
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            cancelled.current = true;
            setEditing(false);
          }
        }}
        className={`w-full min-w-0 rounded border border-emerald-500 bg-white px-1 py-0.5 font-sans dark:bg-neutral-900 ${className}`}
      />
      {error && <span className="block text-xs font-normal text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

function Teams({ data, colorOf, onOpen }: { data: BoardData; colorOf: ColorOf; onOpen: (id: string) => void }) {
  const { board, teams, players } = data;
  const ordered = board
    ? board.teamOrder.map((id) => teams.find((t) => t.id === id)!)
    : [...teams].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {ordered.map((team) => {
          // Current roster: picks still on this team plus players traded in
          const cells = board ? board.grid.flatMap((row) => row).filter((c) => c.teamId === team.id) : [];
          const tradedIn = Object.entries(data.currentTeam)
            .filter(([pid, tid]) => tid === team.id && !cells.some((c) => c.playerId === pid))
            .map(([pid]) => pid);
          return (
            <section key={team.id} className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
              <h2 className="flex items-baseline justify-between gap-2">
                <TeamName data={data} team={team} className="font-bold" />
                {team.slot && <span className="text-xs text-neutral-500">pick #{team.slot}</span>}
              </h2>
              <ul className="mt-2 space-y-1 text-sm">
                {board && !data.preview ? (
                  <>
                    {cells.map((c) => {
                      const p = c.playerId ? players[c.playerId] : undefined;
                      const gone = c.playerId && data.currentTeam[c.playerId] && data.currentTeam[c.playerId] !== team.id;
                      return (
                        <li key={c.overall} className={`flex items-center gap-2 ${gone ? "opacity-40 line-through" : ""}`}>
                          <span className="w-7 shrink-0 text-xs text-neutral-500">R{c.round}</span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: colorOf(c.playerId) ?? "transparent" }}
                            aria-hidden
                          />
                          {p ? (
                            <button type="button" onClick={() => onOpen(p.id)} className="min-w-0 truncate text-left hover:underline">
                              {p.name}
                              {!c.marker && !p.partner && <span className="ml-1 text-xs text-neutral-500">(#{c.overall})</span>}
                            </button>
                          ) : (
                            <span className={c.onClock ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-neutral-400"}>
                              {c.onClock ? "On the clock" : "—"}
                            </span>
                          )}
                          {c.marker && (
                            <span className="ml-auto text-xs" title={c.marker === "captain" ? "Captain" : dealTitle(data, c.teamId)}>
                              {c.marker === "captain" ? <span className="text-amber-500">★</span> : "🔗"}
                            </span>
                          )}
                          {!c.marker && p?.partner && (
                            <span className="ml-auto text-xs" title={`Package deal with ${p.partner}`}>
                              🔗
                            </span>
                          )}
                        </li>
                      );
                    })}
                    {tradedIn.map((pid) => (
                      <li key={pid} className="flex items-center gap-2">
                        <span className="w-7 shrink-0 text-xs text-neutral-500">⇄</span>
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: colorOf(pid) ?? "transparent" }}
                          aria-hidden
                        />
                        <button type="button" onClick={() => onOpen(pid)} className="truncate hover:underline">
                          {players[pid]?.name}
                        </button>
                        <span className="text-xs text-neutral-500">traded in</span>
                      </li>
                    ))}
                  </>
                ) : (
                  // Before the draft: the captain and package deals, in their rounds
                  (() => {
                    const mine = data.locked.filter((l) => l.teamId === team.id).sort((x, y) => x.round - y.round);
                    // Captains who don't play (coaches) have no round: list them first
                    const rows = mine.some((l) => l.marker === "captain")
                      ? mine
                      : [{ teamId: team.id, playerId: team.captainId, round: 0, marker: "captain" as const }, ...mine];
                    return rows.map((l) => (
                      <li key={l.playerId} className="flex items-center gap-2">
                        <span className="w-7 shrink-0 text-xs text-neutral-500">{l.round ? `R${l.round}` : ""}</span>
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: colorOf(l.playerId) ?? "transparent" }}
                          aria-hidden
                        />
                        <button type="button" onClick={() => onOpen(l.playerId)} className="min-w-0 truncate text-left hover:underline">
                          {players[l.playerId]?.name ?? "Captain"}
                        </button>
                        <span className="ml-auto text-xs" title={l.marker === "captain" ? "Captain" : dealTitle(data, l.teamId)}>
                          {l.marker === "captain" ? <span className="text-amber-500">★</span> : "🔗"}
                        </span>
                      </li>
                    ));
                  })()
                )}
              </ul>
            </section>
          );
        })}
        {ordered.length === 0 && <p className="text-sm text-neutral-500">No teams yet.</p>}
      </div>
    </div>
  );
}

function Avatar({ player, size }: { player: BoardPlayer; size: string }) {
  const url = photoUrl(player.photoPath);
  const [first, ...rest] = player.name.split(" ");
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- Supabase Storage photo
    <img src={url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <span
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-neutral-200 font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300`}
    >
      {initials(first, rest.join(" "))}
    </span>
  );
}

function PlayerCard({ player, data, pick, onClose }: { player: BoardPlayer; data: BoardData; pick: PickContext; onClose: () => void }) {
  const position = data.positions.find((p) => p.id === player.positionId);
  const positionById = new Map(data.positions.map((p) => [p.id, p]));
  // Most recent first, stopping at the first season they played in
  const played = new Set(player.history.map((h) => h.seasonId));
  const oldest = data.earlierSeasons.findLastIndex((x) => played.has(x.id));
  const seasonsShown = data.earlierSeasons.slice(0, oldest + 1);
  // Tap the photo to see it bigger; tap anywhere (or Escape) to shrink it back
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (zoomed) setZoomed(false);
      else onClose();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose, zoomed]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      {zoomed && photoUrl(player.photoPath) && (
        <div
          className="fixed inset-0 z-[60] flex cursor-zoom-out items-center justify-center bg-black/75 p-6"
          onClick={(e) => {
            e.stopPropagation();
            setZoomed(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`${player.name}'s photo`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage photo */}
          <img
            src={photoUrl(player.photoPath)!}
            alt={player.name}
            className="max-h-[80vh] w-[min(80vw,28rem)] rounded-2xl object-cover shadow-2xl motion-safe:animate-[zoom-in_150ms_ease-out]"
          />
        </div>
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={player.name}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        <div className="flex items-center gap-4">
          {photoUrl(player.photoPath) ? (
            <button
              type="button"
              onClick={() => setZoomed(true)}
              aria-label={`See ${player.name}'s photo bigger`}
              title="See bigger"
              className="shrink-0 cursor-zoom-in rounded-full focus-visible:outline-2 focus-visible:outline-emerald-500"
            >
              <Avatar player={player} size="h-20 w-20 text-2xl" />
            </button>
          ) : (
            <Avatar player={player} size="h-20 w-20 text-2xl" />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold">{player.name}</h2>
            {position && (
              <span className="mt-1 inline-flex items-center gap-1.5 text-sm">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: position.color }} aria-hidden />
                {position.name}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="self-start rounded-lg p-2 text-xl leading-none text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            ×
          </button>
        </div>

        {pick.canPick && data.available.includes(player.id) && <DraftButton player={player} data={data} pick={pick} onDone={onClose} />}

        {data.contacts && <ContactLines contact={data.contacts[player.id]} />}

        {player.info.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            {player.info.map((i) => (
              <div key={i.label} className="contents">
                <dt className="text-neutral-500">{i.label}</dt>
                <dd>{i.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <PickStatsList stats={statsOf(player)} />

        <div className="space-y-2">
          <h3 className="text-sm font-medium text-neutral-500">Earlier drafts</h3>
          {seasonsShown.length ? (
            // Earlier seasons back to their first one (— when they didn't play); a long list scrolls inside the card
            <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
              {seasonsShown.map((season) => {
                const h = player.history.find((x) => x.seasonId === season.id);
                const pos = h?.positionId ? positionById.get(h.positionId) : undefined;
                return (
                  <li
                    key={season.id}
                    className="border-l-4 border-neutral-200 pl-2 dark:border-neutral-800"
                    style={pos ? { borderLeftColor: pos.color } : undefined}
                    title={pos?.name}
                  >
                    {h ? (
                      <HistoryLine h={h} />
                    ) : (
                      <span className="text-neutral-400">
                        <span className="font-medium">{season.name}</span> - —
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">No earlier drafts.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Every player in the season, split into Undrafted and Drafted, each grouped
 * by position. Captains and package-deal players count as drafted from the start.
 */
function Players({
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
                        {c.marker === "captain" ? <span className="text-amber-500">★</span> : "🔗"}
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
                                🔗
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

/**
 * A captain's queue, in their order. During the draft each player gets a note: likely still there at
 * their next pick, or likely gone before it (if every team drafts by rank; worked out on the phone).
 */
function QueueTab({ data, list, colorOf, onOpen }: { data: BoardData; list: MyList; colorOf: ColorOf; onOpen: (id: string) => void }) {
  const undrafted = new Set(data.available);
  // Ranked by xRank, else average pick (no ranking at all: no notes)
  const expected = expectedSpots(data, (p) => statsOf(p)?.average.overall);
  const by: PlayerSort = Object.keys(data.xrank).length ? "xrank" : "avg";
  const ranking = data.pickHistory
    ? Object.values(data.players)
        .filter((p) => undrafted.has(p.id))
        .sort(comparePlayers(data, by, expected))
        .map((p) => p.id)
    : [];
  const { takenAt, next } = useLikely(data, ranking);
  return (
    <MyListView
      list={list}
      data={data}
      colorOf={colorOf}
      onOpen={onOpen}
      takenBy={(id) => (undrafted.has(id) ? undefined : "a team")}
      note={(id) => {
        if (!next) return undefined;
        const at = takenAt.get(id);
        return at !== undefined && at < next
          ? { text: `Likely gone before your pick (#${next})`, warn: true }
          : { text: `Likely there at #${next}` };
      }}
    />
  );
}

/**
 * Under the board on wide screens (laptops, TVs): who's still available, a
 * column per position. Phones use the Players tab instead.
 */
function UndraftedStrip({
  data,
  onOpen,
  pick,
  myList,
}: {
  data: BoardData;
  onOpen: (id: string) => void;
  pick: PickContext;
  myList: MyList | null;
}) {
  // Captains and admins choose the order within each column (remembered on this device); captains can put their queue first
  const chooser = data.viewer.isAdmin || data.viewer.captainOf.length > 0;
  const choices = sortChoices(data, { position: false, queue: !!myList });
  const [sort, chooseSort] = useRememberedSort(
    `recdraft:strip-sort:${data.league.slug}`,
    defaultSort(data, false),
    choices.map((c) => c.value),
  );
  const expected = useMemo(() => expectedSpots(data, (p) => statsOf(p)?.average.overall), [data]);
  const queueRank = (id: string) => myList?.rank(id) ?? null;
  const list = data.available
    .map((id) => data.players[id])
    .filter(Boolean)
    .sort(chooser ? comparePlayers(data, sort, expected, queueRank) : () => 0);
  // Before the draft: captains and package deals, with the round they're locked into
  const lockedIn = new Map(data.locked.map((l) => [l.playerId, l]));
  const groups = data.positions.length
    ? [
        ...data.positions.map((p) => ({ key: p.id, name: p.name, color: p.color, list: list.filter((x) => x.positionId === p.id) })),
        { key: "none", name: "No position", color: "", list: list.filter((x) => !x.positionId) },
      ].filter((g) => g.list.length || g.key !== "none")
    : [{ key: "all", name: "", color: "", list }];

  return (
    <section className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          Undrafted <span className="font-normal text-neutral-500">({list.length})</span>
        </h2>
        {chooser && list.length > 0 && (
          <select
            value={sort}
            onChange={(e) => chooseSort(e.target.value as PlayerSort)}
            aria-label="Sort undrafted players"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-neutral-500">Everyone&apos;s been drafted.</p>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
          {groups.map((g) => (
            // Each position gets room in proportion to how many players it has left
            <div
              key={g.key}
              className="min-w-40 space-y-1.5 sm:[flex:var(--grow)_1_0]"
              style={{ "--grow": Math.max(g.list.length, 4) } as React.CSSProperties}
            >
              {g.name && (
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {g.color && <span className="h-3 w-3 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />}
                  {g.name} <span className="font-normal text-neutral-500">({g.list.length})</span>
                </h3>
              )}
              <ul className="columns-[10rem] gap-x-2 text-sm">
                {g.list.map((p) => (
                  <li key={p.id} className="break-inside-avoid">
                    <button
                      type="button"
                      onClick={() => onOpen(p.id)}
                      className={`mb-1 block w-full truncate rounded px-2 py-1 text-left hover:brightness-110 ${
                        pick.canPick && !pick.pickable.has(p.id) ? "opacity-35" : ""
                      }`}
                      style={g.color ? { backgroundColor: `${g.color}1f`, borderLeft: `3px solid ${g.color}` } : undefined}
                    >
                      {/* Sorted by My queue: their spot in it */}
                      {sort === "queue" && chooser && queueRank(p.id) && (
                        <span className="float-right pl-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          #{queueRank(p.id)}
                        </span>
                      )}
                      {lockedIn.has(p.id) ? (
                        <span className="flex items-center gap-1">
                          <span className="truncate">{p.name}</span>
                          {lockedIn.get(p.id)!.marker === "captain" ? (
                            <span className="text-amber-500" title="Captain">
                              ★
                            </span>
                          ) : (
                            <span className="text-xs" title={dealTitle(data, lockedIn.get(p.id)!.teamId)}>
                              🔗
                            </span>
                          )}
                          <span className="ml-auto shrink-0 pl-1 text-xs text-neutral-500">(Round {lockedIn.get(p.id)!.round})</span>
                        </span>
                      ) : p.partner ? (
                        // Paired with other regular players: drafting one brings the rest
                        <span className="flex items-center gap-1">
                          <span className="truncate">{p.name}</span>
                          <span className="text-xs" title={`Package deal with ${p.partner}`}>
                            🔗
                          </span>
                        </span>
                      ) : (
                        p.name
                      )}
                    </button>
                  </li>
                ))}
                {g.list.length === 0 && <li className="text-sm text-neutral-500">All drafted</li>}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

type PickContext = {
  /** The viewer can make the current pick (captain on the clock, or an admin) */
  canPick: boolean;
  /** Team on the clock */
  teamName: string;
  /** Players that team can legally take */
  pickable: Set<string>;
  /** Draft this player for the team on the clock (shows on the board right away) */
  draft: (playerId: string) => void;
};

/** "You're on the clock", "3 picks until your turn", or admin controls. */
function ViewerBanner({
  data,
  canPick,
  myList,
  draft,
  onSendLinks,
}: {
  data: BoardData;
  canPick: boolean;
  myList: MyList | null;
  draft: (playerId: string) => void;
  onSendLinks: () => void;
}) {
  const { viewer, board, season, teams } = data;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!viewer.signedIn || (!viewer.isAdmin && !viewer.captainOf.length)) return null;
  if (season.status === "locked" && !season.historical) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-100 px-4 py-3 dark:bg-neutral-900">
        <p className="text-sm">The draft is locked: these are the final results.</p>
        {viewer.isAdmin && !season.archived && (
          <a
            href={`/${data.league.slug}/admin/seasons/${season.slug}/board`}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-white dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            <span aria-hidden>✎</span> Edit board
          </a>
        )}
      </div>
    );
  }
  if (season.status !== "drafting" && season.status !== "complete") {
    return viewer.captainOf.length ? (
      <p className="rounded-lg bg-neutral-100 px-4 py-2 text-sm dark:bg-neutral-900">
        You&apos;re captaining <span className="font-semibold">{teams.find((t) => t.id === viewer.captainOf[0])?.name}</span>. You&apos;ll
        draft from this page once the draft starts.
      </p>
    ) : null;
  }

  const clock = board?.onClock;
  const onClock = clock && viewer.captainOf.includes(clock.teamId);
  // Paused: captains wait (admins can still pick for them)
  const paused = !!onClock && (!!data.clock.pausedMs || data.clock.held) && !viewer.isAdmin;
  const mine = onClock && !paused;
  const order = board ? board.grid.flat().sort((a, b) => a.overall - b.overall) : [];
  const next = clock
    ? order.find((c) => c.overall > clock.overall && !c.marker && !c.playerId && viewer.captainOf.includes(c.teamId))
    : undefined;
  const picksAway = next && clock ? order.filter((c) => c.overall >= clock.overall && c.overall < next.overall && !c.marker).length : 0;
  const clockTeam = clock ? teams.find((t) => t.id === clock.teamId)?.name : "";

  // Captain on the clock: their highest-ranked player they can legally take
  const topPick = mine && myList ? myList.ids.find((id) => data.pickable.includes(id)) : undefined;
  const draftTop = () => topPick && confirm(`Draft ${data.players[topPick]?.name}?`) && draft(topPick);

  const undo = () =>
    confirm("Undo the last pick?") &&
    start(async () => {
      setError(null);
      const r = await undoLastPick(data.league.slug, season.slug).catch(() => ({ error: NO_CONNECTION }));
      if (r.error) setError(r.error);
    });

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 ${
        mine ? "animate-pulse bg-emerald-600 text-white [animation-iteration-count:3]" : "bg-neutral-100 dark:bg-neutral-900"
      }`}
    >
      <p className="text-sm">
        {paused ? (
          <span className="font-semibold">⏸ The draft is paused. You&apos;re up as soon as it resumes.</span>
        ) : mine ? (
          <span className="text-base font-bold">You&apos;re on the clock! Tap a player to draft them.</span>
        ) : canPick ? (
          <>
            Admin: you can pick for <span className="font-semibold">{clockTeam}</span>. Tap a player to draft them.
          </>
        ) : viewer.captainOf.length && clock ? (
          next ? (
            <>
              {picksAway} pick{picksAway === 1 ? "" : "s"} until your turn.
            </>
          ) : (
            "Your roster is full."
          )
        ) : season.status === "complete" ? (
          "The draft is complete."
        ) : null}
      </p>
      <span className="flex items-center gap-2">
        {error && <span className="text-xs text-red-600 dark:text-red-300">{error}</span>}
        {topPick && (
          <button
            type="button"
            onClick={draftTop}
            disabled={pending}
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
          >
            Draft #{myList!.rank(topPick)} in my queue: {data.players[topPick]?.name}
          </button>
        )}
        {viewer.isAdmin && data.captainContacts && season.status === "drafting" && (
          <button
            type="button"
            onClick={onSendLinks}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              mine
                ? "bg-white/20 hover:bg-white/30"
                : "border border-neutral-300 hover:bg-white dark:border-neutral-700 dark:hover:bg-neutral-800"
            }`}
          >
            Send captain links
          </button>
        )}
        {viewer.isAdmin && (season.status === "complete" || season.status === "drafting") && !season.archived && (
          <a
            href={`/${data.league.slug}/admin/seasons/${season.slug}/board`}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-white dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            <span aria-hidden>✎</span> Edit board
          </a>
        )}
        {viewer.isAdmin && (board?.made ?? 0) > 0 && (
          <button
            type="button"
            onClick={undo}
            disabled={pending}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
              mine
                ? "bg-white/20 hover:bg-white/30"
                : "border border-neutral-300 hover:bg-white dark:border-neutral-700 dark:hover:bg-neutral-800"
            }`}
          >
            {pending ? "Undoing…" : "Undo last pick"}
          </button>
        )}
      </span>
    </div>
  );
}

/** In the player card: draft this player (or why they can't be drafted right now). */
function DraftButton({ player, data, pick, onDone }: { player: BoardPlayer; data: BoardData; pick: PickContext; onDone: () => void }) {
  const allowed = pick.pickable.has(player.id);
  const position = data.positions.find((p) => p.id === player.positionId)?.name;

  if (!allowed) {
    return (
      <p className="rounded-lg bg-neutral-100 px-3 py-2 text-sm text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
        {pick.teamName} can&apos;t take another {position ?? "player at this position"}: those spots are full.
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        // On the board right away; the card closes so they can see it land
        pick.draft(player.id);
        onDone();
      }}
      className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-base font-bold text-white hover:bg-emerald-700"
    >
      {`Draft ${player.firstName} to ${pick.teamName}`}
    </button>
  );
}

/** Approved trades under the board: which teams swapped which players (with their original picks). */
function TradeHistory({ data, onOpen }: { data: BoardData; onOpen: (id: string) => void }) {
  if (!data.tradeHistory.length) return null;
  const player = (id: string, pick: number | null) => (
    <button type="button" onClick={() => onOpen(id)} className="font-medium hover:underline">
      {data.players[id]?.name ?? "Someone"}
      {pick != null && (
        <span className="ml-1 text-xs font-normal text-neutral-500" title="Where they were drafted">
          #{pick}
        </span>
      )}
    </button>
  );
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Trades ({data.tradeHistory.length})</h2>
      <ul className="space-y-2">
        {data.tradeHistory.map((t) => (
          <li key={t.id} className="rounded-xl border border-neutral-200 px-4 py-3 text-sm dark:border-neutral-800">
            <p className="font-semibold">
              {t.teamA} <span aria-label="traded with">⇄</span> {t.teamB}
            </p>
            <ul className="mt-1 space-y-0.5">
              {t.swaps.map((s) => (
                <li key={s.a.id} className="flex flex-wrap items-center gap-x-2">
                  {player(s.a.id, s.a.pick)}
                  <span className="text-neutral-400" aria-hidden>
                    ⇄
                  </span>
                  <span className="sr-only">swapped with</span>
                  {s.b.id && player(s.b.id, s.b.pick)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Phone and email with copy buttons (captains and admins, once the draft is locked). */
function ContactLines({ contact }: { contact?: { phone: string | null; email: string | null } }) {
  const rows = [
    { label: "Phone", value: contact?.phone ?? null, href: contact?.phone ? `tel:${contact.phone}` : "" },
    { label: "Email", value: contact?.email ?? null, href: contact?.email ? `mailto:${contact.email}` : "" },
  ].filter((r) => r.label !== "Email" || r.value); // no Email line when there isn't one
  return (
    <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="contents">
          <dt className="text-neutral-500">{r.label}</dt>
          <dd className="min-w-0 truncate">
            {r.value ? (
              <a href={r.href} className="text-emerald-700 hover:underline dark:text-emerald-400">
                {r.value}
              </a>
            ) : (
              <span className="text-neutral-400">None on file</span>
            )}
          </dd>
          <dd>{r.value && <CopyIcon text={r.value} label={`Copy ${r.label.toLowerCase()}`} />}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A mock draft on its own, read-only (admins' Mock drafts page): the board grid, and player cards on tap. */
export function MockDraftView({ data }: { data: BoardData }) {
  const [openPlayer, setOpenPlayer] = useState<string | null>(null);
  const positionById = new Map(data.positions.map((p) => [p.id, p]));
  const colorOf = (playerId: string | null) => (playerId ? positionById.get(data.players[playerId]?.positionId ?? "")?.color : undefined);
  if (!data.mock) return null;
  return (
    <div className="space-y-3">
      <Grid board={data.mock.board} data={data} colorOf={colorOf} onOpen={setOpenPlayer} preview={false} />
      {openPlayer && data.players[openPlayer] && (
        <PlayerCard
          player={data.players[openPlayer]}
          data={data}
          pick={{ canPick: false, teamName: "", pickable: new Set(), draft: () => {} }}
          onClose={() => setOpenPlayer(null)}
        />
      )}
    </div>
  );
}

/**
 * "Make mock draft" on the board before the draft: captains go to their My mock tab, admins to their
 * own mock (started if needed). Guests (public seasons only) give their email (and their name, unless
 * it's a player's on file), confirm it from their inbox, and then get their own mock.
 */
function MakeMockButton({ data, openMine }: { data: BoardData; openMine: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "email" | "name" | "waiting">("idle");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [waitKey, setWaitKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A guest's mock on this device (the button then says Edit)
  const key = `recdraft:mock:${data.season.id}`;
  const remembered = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  // The remembered mock might have been deleted since: then forget it (the button goes back to Make)
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    if (!remembered) return;
    let live = true;
    guestMockExists(remembered).then((ok) => {
      if (ok || !live) return;
      try {
        window.localStorage.removeItem(key);
      } catch {}
      setGone(remembered);
    });
    return () => {
      live = false;
    };
  }, [remembered, key]);
  const mine = remembered && remembered !== gone ? remembered : null;
  // Arriving from a dead mock link ("Start a new mock draft"): open the pop-up
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mock") !== "new") return;
    if (data.viewer.isAdmin || data.viewer.captainOf.length) return;
    window.history.replaceState(null, "", window.location.pathname);
    const t = setTimeout(() => setStep("email"), 0);
    return () => clearTimeout(t);
  }, [data.viewer.isAdmin, data.viewer.captainOf.length]);
  // Waiting for them to confirm their email (on any device): check every few seconds
  useEffect(() => {
    if (step !== "waiting" || !waitKey) return;
    const t = setInterval(async () => {
      const r = await guestMockStatus(waitKey);
      if (!r.token) return;
      clearInterval(t);
      try {
        window.localStorage.setItem(key, r.token);
      } catch {}
      router.push(`/p/${r.token}`);
    }, 3000);
    return () => clearInterval(t);
  }, [step, waitKey, key, router]);

  const captain = data.viewer.captainOf.length > 0 && !data.viewer.isAdmin && !!data.captainMock;
  const admin = data.viewer.isAdmin;
  if (!admin && !captain && data.isPrivate) return null;
  const button =
    "rounded-lg border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40";
  const field = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-950";

  const send = () =>
    start(async () => {
      setError(null);
      const r = await startGuestMock(data.league.slug, data.season.slug, email, step === "name" ? name : undefined);
      if (r.needName) return setStep("name");
      if (r.error || !r.waitKey) return setError(r.error ?? "Couldn't start it.");
      setWaitKey(r.waitKey);
      setStep("waiting");
    });

  // Email (and name if needed), then waiting for verification: a pop-up over the greyed-out board
  const close = () => {
    setStep("idle");
    setError(null);
  };
  const popup =
    step === "idle" ? null : (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-sm space-y-4 rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900">
          {step === "waiting" ? (
            <>
              <h2 className="text-lg font-semibold">
                <span className="mr-2 inline-block animate-pulse text-emerald-600">●</span>Waiting for email verification
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                We sent a link to <span className="font-medium text-neutral-900 dark:text-neutral-100">{email}</span>. Open it on any
                device, and your mock draft opens here on its own. We&apos;ll also email you its link so you can come back to it later.
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                <button
                  type="button"
                  disabled={pending}
                  onClick={send}
                  className="text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-400"
                >
                  {pending ? "Sending…" : "Send it again"}
                </button>
                <button type="button" onClick={() => setStep("email")} className="text-neutral-500 hover:underline">
                  Use a different email
                </button>
                <button type="button" onClick={close} className="ml-auto text-neutral-500 hover:underline">
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">Make your own mock draft</h2>
                <p className="text-sm text-neutral-500">
                  {step === "email"
                    ? "Enter your email. We'll send a link to confirm it, then your mock draft opens."
                    : "We don't have that email on file. What's your name? The league admins see it with your mock draft."}
                </p>
              </div>
              {step === "email" ? (
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-label="Your email"
                  autoFocus
                  autoCapitalize="none"
                  className={field}
                />
              ) : (
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  aria-label="Your name"
                  autoFocus
                  maxLength={60}
                  className={field}
                />
              )}
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={close}
                  className="rounded-lg px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending || (step === "email" ? !email.includes("@") : name.trim().length < 2)}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {pending ? "Sending…" : "Continue"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (captain) return openMine();
          if (admin)
            return start(async () => {
              const r = await openMyOwnMock(data.league.slug, data.season.slug);
              if (r?.error) setError(r.error);
            });
          if (mine) return router.push(`/p/${mine}?board=/${data.league.slug}/${data.season.slug}`);
          setStep("email");
        }}
        className={button}
      >
        {/* Already started (or done): Edit; the browser remembers a guest's */}
        {(captain ? !!data.captainMock?.initial : admin ? data.adminHasMock : !!mine) ? "Edit mock draft" : "Make mock draft"}
      </button>
      {error && step === "idle" && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
      {popup}
    </div>
  );
}
