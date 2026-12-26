"use client";

import { Icon } from "@/components/icon";
import { SoundButton, usePickSound } from "@/components/pick-sound";
import { useKeepAwake } from "@/lib/keep-awake";
import { PrintRosters } from "@/components/print-rosters";
import { pathForTab, type LinkableTab } from "@/lib/board-tabs";
import { WithIcons } from "@/components/trophy";
import { PickStatsList } from "@/components/pick-stats";
import { CopyIcon } from "@/components/copy-icon";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { photoUrl } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { displayUrl } from "@/lib/url";
import { guestMockExists, guestMockStatus, logMockView, makePick, startGuestMock, undoLastPick } from "./actions";
import { openMyOwnMock } from "../admin/seasons/personal-mock-actions";
import { TeamSummary, useMyList, type MyList } from "./captain";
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
import { dealTitle, statsOf, teamFull, teamMembers, withPendingPick } from "./board-logic";
import { CornerButtons } from "./corner-buttons";
import { Avatar, NO_CONNECTION, TeamName, type ColorOf, type PickContext } from "./board-shared";
import { Grid } from "./board-grid";
import { QueueTab } from "./queue-tab";
import { Players } from "./players-list";
import { UndraftedStrip } from "./undrafted-strip";
import { retryDelay } from "./retry-delay";

type Tab = "summary" | "board" | "mock" | "mymock" | "teams" | "available" | "queue";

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

  // While drafting: a quick "anything changed?" check every 20s as a safety net (live updates usually arrive first);
  // otherwise a full reload every 1 or 5 minutes (see below)
  const drafting = season.status === "drafting";
  // Changes are pushed the moment they happen; the timer is only a safety net in case a message is missed
  // Signed-in screens (captains, admins) each build their own board, so they spread out a little; everyone else
  // shares one cached board and can reload straight away
  useLiveRefresh(
    season.id,
    // Drafting: 20s safety net for everyone. Idle: broadcasts carry changes, so a screen that gets them only
    // needs a slow safety net (5 min); `data.poll` screens (non-admins on a private season) may not get
    // broadcasts, so they keep a shorter one (1 min).
    drafting ? 20_000 : data.poll ? 60_000 : 300_000,
    drafting,
    served.version,
    picking,
    data.viewer.signedIn ? SPREAD_MS : 0,
    !data.viewer.signedIn,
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
            <CornerButtons captainView={captainView} showSound={season.status === "drafting" && !preview} sound={sound} />
            <p className="font-medium text-neutral-800 dark:text-neutral-200">The draft hasn&apos;t started yet</p>
            <p>
              {teams.length} teams · {Object.keys(players).length} players
            </p>
          </div>
        )}
        {board && !preview && (
          <div className="col-span-2 text-sm sm:col-span-1 sm:justify-self-end sm:text-right">
            <CornerButtons captainView={captainView} showSound={season.status === "drafting" && !preview} sound={sound} />
            {onClockTeam ? (
              <p>
                On the clock: <span className="font-bold">{onClockTeam.name}</span>{" "}
                <span className="text-neutral-500">
                  (round {board.onClock!.round}, pick {board.onClock!.overall})
                </span>
              </p>
            ) : (
              <p className="flex items-center gap-2 font-semibold text-emerald-700 sm:justify-end dark:text-emerald-400">
                {season.status === "locked" ? (
                  <>
                    <Icon name="lock" /> Results locked
                  </>
                ) : (
                  "Draft complete"
                )}
                {data.viewer.isAdmin && season.status === "complete" && !season.archived && (
                  <button
                    type="button"
                    onClick={() => setLockDismissed(false)}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    <Icon name="lock" /> Lock results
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
          <span>
            <Icon name="link" /> Package deal
          </span>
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

/** Screens spread their reloads over this long, so they don't all hit the server at once */
const SPREAD_MS = 600;

function useLiveRefresh(
  seasonId: string,
  everyMs: number,
  fingerprint: boolean,
  version: string,
  picking: { readonly current: boolean },
  spreadMs: number,
  // Signed-out screens share one cached board: a wider random delay lets the first screen's request warm the cache for the rest
  publicScreen: boolean,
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
    let failures = 0;
    // Last broadcast, announced check or reload: the safety net skips itself shortly after (its 10s bucket can be stale)
    let lastSignal = 0;
    const checkDelay = () => (publicScreen ? 300 + Math.random() * 1_700 : 150 + Math.random() * spreadMs);
    const reloadSpread = publicScreen ? 1_700 : spreadMs;
    // Announcements heard longer ago than this are stale (a laptop that slept): the server refuses them, so ask the
    // plain way. Measured on this device's own clock (when it heard the announcement), so a wrong clock doesn't matter.
    const STALE_AT_MS = 10 * 60_000;
    let heardAt = 0;
    // This device's clock against the server's (from each answer's Date header), for the safety-net bucket
    let skew = 0;
    // The board was closed: answers still on their way do nothing
    let disposed = false;
    // A pick sets off a burst of changes (the pick, the clock, forced picks): wait a moment so it's one reload,
    // and leave at least 0.7s between reloads so a busy draft doesn't stack them up. Each screen also waits
    // a random extra moment, so a room full of screens doesn't reload in the same instant.
    const refresh = () => {
      if (reload) clearTimeout(reload);
      const wait = Math.max(150, 700 - (Date.now() - lastRun)) + Math.random() * reloadSpread;
      reload = setTimeout(() => {
        if (disposed) return;
        // Offline, a reload would replace the board with the browser's offline page: wait for "online"
        // Hidden tabs catch up when they come back (visibilitychange)
        if (!navigator.onLine || document.visibilityState !== "visible") return;
        lastRun = lastSignal = Date.now();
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
    const check = async (at?: number, followUp = false, skewRetry = false): Promise<void> => {
      if (disposed) return;
      if (at && Date.now() - heardAt > STALE_AT_MS) at = undefined;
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
      if (at) lastSignal = Date.now();
      try {
        // The follow-up check asks a different address, so it gets a fresh answer (shared again by everyone)
        const key = at ? `at=${at}${followUp ? "&n=2" : ""}` : `b=${Math.floor((Date.now() + skew) / 10_000)}`;
        const res = await fetch(`/api/board-version?season=${seasonId}&${key}`);
        if (disposed) return;
        // Learned from safety-net answers only (cached 10s at most; Age says how long), not the 5-minute `at` ones
        const serverNow = Date.parse(res.headers.get("date") ?? "") + (Number(res.headers.get("age")) || 0) * 1000;
        if (!at && serverNow) skew = serverNow - Date.now();
        // The server refused the question (400: a stale `at`, or this device's clock far off). Asking the same
        // again won't help: an announced check falls back to the plain one, and the plain one tries once more
        // with the server's clock; if that's refused too, reload now and then rather than go quiet.
        if (res.status >= 400 && res.status < 500) {
          if (at) return void check();
          if (!skewRetry) return void check(undefined, false, true);
          if (Date.now() - failedAt > 15_000) {
            failedAt = Date.now();
            refresh();
          }
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const { v } = (await res.json()) as { v: string };
        failures = 0;
        // A retry left over from an earlier failure isn't needed any more
        if (retry) clearTimeout(retry);
        if (!v || v === shown.current) return;
        // Already asked for this one: give that reload a few seconds to land
        if (v === askedFor && Date.now() - askedAt < 6_000) return;
        askedFor = v;
        askedAt = Date.now();
        refresh();
      } catch {
        if (disposed) return;
        // No answer (the server or database is slow): ask again shortly; reload now and then to be safe
        if (!navigator.onLine) return;
        if (retry) clearTimeout(retry);
        // Back off while it keeps failing (2-3s, ~5s, ~10s, ~20s, then 30s) so a struggling server isn't piled on
        const delay = retryDelay(++failures, Math.random());
        retry = setTimeout(() => void check(at, followUp), delay);
        if (Date.now() - failedAt > Math.max(15_000, delay)) {
          failedAt = Date.now();
          refresh();
        }
      }
    };
    const changed = (at?: number) => {
      if (disposed) return;
      if (at) lastSignal = heardAt = Date.now();
      if (!fingerprint) return refresh();
      if (at) lastAt = Math.max(lastAt, at);
      if (soon) clearTimeout(soon);
      // A burst of changes (pick, clock, forced picks) becomes one check, spread out across screens
      soon = setTimeout(() => void check(at ? lastAt : undefined), checkDelay());
      // And one more a few seconds later, in case the first answer came before everything had landed
      if (at) {
        // Keep a pending follow-up: a burst shouldn't keep pushing it back
        follow ??= setTimeout(() => {
          follow = null;
          void check(lastAt, true);
        }, 2_500 + checkDelay());
      }
    };
    // The database announces each change to this season (see the board_changed trigger): one short message
    // to every screen, instead of every screen listening to the tables
    const supabase = createClient();
    let subscribedBefore = false;
    const channel = supabase
      .channel(`board:${seasonId}`)
      .on("broadcast", { event: "changed" }, (msg) => changed(Number((msg.payload as { at?: number } | undefined)?.at) || undefined))
      .subscribe((status) => {
        // Subscribed again after a drop: messages may have been missed. (Not the first time: the page just loaded.)
        if (status === "SUBSCRIBED") {
          if (subscribedBefore) changed();
          subscribedBefore = true;
        }
      });
    // Catch up after a phone wakes up or a tab comes back, and check every so often as a safety net
    if (fingerprint) void check();
    const onVisible = () => document.visibilityState === "visible" && changed();
    document.addEventListener("visibilitychange", onVisible);
    // Back online: catch up
    const onOnline = () => changed();
    window.addEventListener("online", onOnline);
    const poll = setInterval(() => {
      // While checks are failing, the backed-off retry is in charge
      if (document.visibilityState !== "visible" || Date.now() - lastSignal < 12_000 || failures > 0) return;
      if (fingerprint) void check();
      else refresh();
    }, everyMs);
    return () => {
      disposed = true;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(channel);
      if (reload) clearTimeout(reload);
      if (soon) clearTimeout(soon);
      if (retry) clearTimeout(retry);
      if (follow) clearTimeout(follow);
    };
  }, [seasonId, router, everyMs, fingerprint, picking, spreadMs, publicScreen]);
}

/** 2025 Fall · R3 (#9) · Ballers 🏆 · Casey Brooks (🏆, drawn as the trophy icon: that team won the season) */
function HistoryLine({ h }: { h: BoardPlayer["history"][number] }) {
  const team = h.team && h.champion ? `${h.team} 🏆` : h.team;
  const parts = [h.round ? `R${h.round}${h.overall ? ` (#${h.overall})` : ""}` : "—", team, h.captain].filter(Boolean);
  return (
    <>
      <span className="font-medium">{h.season}</span>
      <span className="text-neutral-500"> · </span>
      <WithIcons text={parts.join(" · ")} />
      {h.wasCaptain && (
        <span className="ml-1 text-amber-500" title="Captain">
          ★
        </span>
      )}
      {h.partner && (
        <span className="ml-1" title={`Package deal with ${h.partner}`}>
          <Icon name="link" label={`Package deal with ${h.partner}`} />
        </span>
      )}
    </>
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
                              {c.marker === "captain" ? (
                                <span className="text-amber-500">★</span>
                              ) : (
                                <Icon name="link" label={dealTitle(data, c.teamId)} />
                              )}
                            </span>
                          )}
                          {!c.marker && p?.partner && (
                            <span className="ml-auto text-xs" title={`Package deal with ${p.partner}`}>
                              <Icon name="link" label={`Package deal with ${p.partner}`} />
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
                          {l.marker === "captain" ? (
                            <span className="text-amber-500">★</span>
                          ) : (
                            <Icon name="link" label={dealTitle(data, l.teamId)} />
                          )}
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
          <span className="font-semibold">
            <Icon name="pause" /> The draft is paused. You&apos;re up as soon as it resumes.
          </span>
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
      <h2 className="text-sm font-semibold text-neutral-500">Trades ({data.tradeHistory.length})</h2>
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
