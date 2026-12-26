import "server-only";
import { allRows } from "@/lib/all-rows";
import { boardFingerprint } from "./board-fingerprint";
import { tradeApprovalOf, type TradeApproval } from "./trade-approval";
import { nameKey, nameSortOf } from "./name-sort";
import { notFound } from "next/navigation";
import { cacheLife } from "next/cache";
import { getSignedIn } from "./auth";
import { buildBoard, type Board } from "./board";
import { availablePlayers, buildPickOrder, currentSlot, openRounds } from "./draft";
import { fitMock, mockBoard, type MockDraft, type MockPick } from "./mock";
import { computeXRanks, type SortData } from "./sort-data";
import { officialMock as loadOfficialMock } from "./official-mock";
import type { SeasonSetup } from "./draft";
import { mockEditorData } from "./mock-editor-data";
import { photoUrl } from "./photos";
import { getViewer, type Viewer } from "./viewer";
import { logActivity } from "./activity";
import {
  compareSeasons,
  defaultTeamNamesById,
  historyTeams,
  lastInitial,
  loadSeasonData,
  playerName,
  seasonDates,
  shortName,
  type SeasonData,
} from "./seasons";
import { createAdminClient, createPublicClient } from "./supabase/server";
import { captainsSee, forCaptain, type ContactShown } from "./contact-rules";
import type { CustomField, League, Season } from "./types";
import { loadSponsors, toSponsor, type Sponsor } from "./sponsors";
import { textingStatus, type TextingStatus } from "./sms";

export interface BoardPlayer {
  id: string;
  name: string;
  firstName: string;
  /** Sort key by the league's default sort (first or last name) */
  sortKey: string;
  photoPath: string | null;
  positionId: string | null;
  /** Custom field values, in field order */
  info: { label: string; value: string }[];
  /** Package-deal partner(s) this season, as "A" or "A and B", for imported seasons (any pairs were allowed then) */
  partner: string | null;
  history: {
    seasonId: string;
    season: string;
    round: number | null;
    overall: number | null;
    positionId: string | null;
    team: string | null;
    /** That team's captain */
    captain: string | null;
    /** That team won the season (🏆) */
    champion: boolean;
    wasCaptain: boolean;
    partner: string | null;
  }[];
}

export interface BoardData {
  /** Fingerprint of the picks, clock and teams (see boardFingerprint): live boards reload only when it changes */
  version: string;
  /** logoUrl is the season's logo (behind the board) */
  league: { name: string; slug: string; homepageUrl: string | null; logoUrl: string | null };
  season: {
    id: string;
    name: string;
    slug: string;
    status: Season["status"];
    archived: boolean;
    historical: boolean;
    linkUrl: string | null;
    dates: string;
    /** The team that won this season (🏆), once it's locked */
    championTeamId: string | null;
    /** Who has to OK a trade: the other captain only, or then a league admin too */
    tradeApproval: TradeApproval;
  };
  /** customName is "" when the team uses the default ("Team <captain>") */
  teams: { id: string; name: string; customName: string; defaultName: string; captainId: string; slot: number | null }[];
  /** The grid. Before the draft starts it's a preview: teams by name, captains and package deals filled in */
  board: Board | null;
  /** True before the draft starts: no order or pick numbers yet */
  preview: boolean;
  players: Record<string, BoardPlayer>;
  positions: { id: string; name: string; color: string }[];
  fields: { id: string; name: string; type: CustomField["type"]; options: string[]; sortable: boolean }[];
  /** Roster players not yet drafted (and not captains/package deals) */
  available: string[];
  /** Current team of each drafted player (differs from the drafting team after a trade) */
  currentTeam: Record<string, string>;
  /** Who's looking: admin and/or captain of which teams */
  viewer: Omit<Viewer, "email" | "userId"> & { signedIn: boolean };
  /** Players the team on the clock can legally take right now (position limits applied) */
  pickable: string[];
  /** Only for a captain viewing their own season: their private priority lists and team contacts */
  captain: CaptainData | null;
  /** Captains and admins: this season's trades (newest first) */
  trades: TradeView[] | null;
  /** Before the draft: captains and package deals per team (they aren't on the board without an order) */
  locked: { teamId: string; playerId: string; round: number; marker: "captain" | "deal" }[];
  /** The league admins' saved mock draft, laid out like the board */
  mock: { board: Board; updatedAt: string } | null;
  /** A captain's own private mock draft (before the draft only) */
  captainMock: CaptainMockData | null;
  /** Pick timer: off until an admin starts it */
  /** held: an admin paused picks with no timer running */
  clock: { pickSeconds: number; deadline: string | null; pausedMs: number | null; serverNow: number; held: boolean };
  /** The season is private (admins, its captains and people with its board link can see it) */
  isPrivate: boolean;
  /** Some of this season's players were drafted in an earlier season (Average pick and xRank show only then) */
  pickHistory: boolean;
  /** Player → xRank (1 = expected first pick); players without any data are left out ("??") */
  xrank: Record<string, number>;
  /** An admin already has their own mock for this season (the board's button then says Edit) */
  adminHasMock: boolean;
  /** Check for changes every few seconds instead of live updates (private season, not an admin) */
  poll: boolean;
  /** Opened through the private board link (recdraft.app/b/…) */
  viaShareLink: boolean;
  /**
   * After the draft is locked, captains of this season and admins see every
   * player's phone and email on their card. Null otherwise.
   */
  contacts: Record<string, { phone: string | null; email: string | null }> | null;
  /** The league's seasons before this one, most recent first: every player card lists them all (— if they didn't play) */
  earlierSeasons: { id: string; name: string }[];
  /** Sponsor logos for the bottom of the board (the season's own list, or the league's) */
  sponsors: Sponsor[];
  /** Approved trades, oldest first, for everyone: who swapped with whom, with their original pick numbers */
  tradeHistory: TradeSummary[];
  /**
   * A drafted player's package-deal partners waiting for an admin to place them:
   * the draft is frozen until then. openRounds is only filled in for admins.
   */
  pendingDeal: { teamName: string; player: string; partners: { id: string; name: string }[]; openRounds: number[] } | null;
  /** Only for admins: each captain's contact info, for sending login links */
  /** Admins only: whether texts can go out through Twilio, and why not */
  texting: TextingStatus | null;
  captainContacts: { teamId: string; playerId: string; name: string; phone: string | null; email: string | null }[] | null;
}

export interface TradeSummary {
  id: string;
  teamA: string;
  teamB: string;
  /** Each pair swapped spots: a went from team A to team B, b the other way */
  swaps: { a: { id: string; pick: number | null }; b: { id: string; pick: number | null } }[];
  approvedAt: string;
}

export interface TradeView {
  id: string;
  status: "proposed" | "accepted" | "approved" | "rejected" | "cancelled";
  fromTeamId: string;
  toTeamId: string;
  /** Players going from → to */
  give: string[];
  /** Players coming back to → from */
  receive: string[];
  createdAt: string;
}

export interface CaptainMockData {
  teamId: string;
  /** Their saved mock, if any */
  initial: MockDraft | null;
  teams: { id: string; name: string; min?: number | null; max?: number | null }[];
  shape: { rounds: number; format: "snake" | "linear"; reverseFinalRound: boolean };
  players: Record<string, { name: string; sortKey?: string; color?: string; note?: string; locked?: boolean; marker?: "captain" | "deal" }>;
  locked: { teamId: string; round: number; playerId: string }[];
  limits: Record<string, number>;
  /** Sorts for the player list: Average pick, xRank, Sortable fields */
  sortData?: SortData;
  /** The season setup, for Draft mode's auto-fill */
  setup?: SeasonSetup;
}

export interface CaptainData {
  /** Team id → ranked player ids (best first) */
  lists: Record<string, string[]>;
  /** Team id → players that team can still take (position counts), for their list */
  eligible: Record<string, string[]>;
  /** Phone/email of everyone on the captain's team(s), for the team summary */
  contacts: Record<string, { phone: string | null; email: string | null }>;
  /** While drafting: the draft's rules, to work out who's likely left at their next picks */
  setup?: SeasonSetup;
}

const NOBODY: Viewer = { userId: null, email: null, isAdmin: false, captainOf: [] };

/**
 * How a board is seen, apart from personal extras: read as an admin (server key) or as a visitor
 * (row-level security), and with full last names or "Bob R." (league privacy). Everyone with the same
 * look gets the same shared board.
 */
interface Look {
  source: "admin" | "anon";
  fullNames: boolean;
}

/** What personalize needs from building the shared board (plain data, so it can be cached) */
interface Inside {
  league: League;
  season: Season;
  hidden: boolean;
  setup: SeasonSetup;
  teams: SeasonData["teams"];
  picks: SeasonData["picks"];
  deals: SeasonData["deals"];
  roster: SeasonData["roster"];
  /** Player id → full name */
  names: Record<string, string>;
}

interface Shared {
  data: BoardData;
  inside: Inside;
}

/**
 * Everything the board shows, for whoever is looking. Uses the anonymous client for the public, so
 * contact info is never included. opts.captainMockOf: admins only, show that team's captain mock
 * draft in place of the league's (Mock drafts page)
 *
 * The board is built in two parts: what everyone who sees it the same way shares (built once per
 * change and cached, see sharedBoard) and each person's private extras (personalize). So a live draft
 * builds a handful of boards per pick, not one per screen.
 */
export async function loadBoard(
  leagueSlug: string,
  seasonSlug: string,
  opts: { captainMockOf?: string; shareKey?: string } = {},
): Promise<BoardData> {
  const admin = createAdminClient();
  // One request: the season (with its league), and its picks and teams for the live draft's fingerprint
  const { data: row } = await admin
    .from("seasons")
    .select(
      "*, leagues!inner(id, is_private, public_last_names), picks!picks_season_id_fkey(overall, player_id, current_team_id), teams!teams_season_id_fkey(id, name, captain_player_id, draft_slot)",
    )
    .eq("slug", seasonSlug)
    .eq("leagues.slug", leagueSlug)
    .maybeSingle<
      Season & {
        leagues: { id: string; is_private: boolean; public_last_names: boolean | null };
        picks: Parameters<typeof boardFingerprint>[1];
        teams: Parameters<typeof boardFingerprint>[2];
      }
    >();
  if (!row) notFound();
  const { leagues: rowLeague, picks: rowPicks, teams: rowTeams, ...rowSeason } = row;
  const version = boardFingerprint(rowSeason, rowPicks ?? [], rowTeams ?? []);
  const hidden = row.is_private || row.leagues.is_private;
  const viaShareLink = !!opts.shareKey && (await shareTokenOf(row.id)) === opts.shareKey;
  const signedIn = await getSignedIn();
  const viewer =
    signedIn || hidden
      ? await getViewer(
          rowLeague.id,
          (rowTeams ?? []).map((t) => ({ id: t.id, captain_player_id: t.captain_player_id })),
          // Every screen reloads on every pick: reuse who's looking for a few seconds (actions check fresh)
          { cached: true },
        )
      : NOBODY;
  // Private league or season: admins, this season's captains, and anyone with its board link
  if (hidden && !viewer.isAdmin && !viewer.captainOf.length && !viaShareLink) notFound();

  const look: Look = {
    source: hidden || viewer.isAdmin ? "admin" : "anon",
    fullNames: row.leagues.public_last_names !== false || viewer.isAdmin || viewer.captainOf.length > 0,
  };
  // A captain's own mock (before the draft) and an admin's look at a captain's mock need the full season data
  const fresh = !!opts.captainMockOf || (row.status === "setup" && viewer.captainOf.length > 0);
  const built = fresh ? await buildShared(leagueSlug, seasonSlug, look) : await sharedBoardOnce(leagueSlug, seasonSlug, version, look);
  return personalize(built, viewer, opts, viaShareLink, fresh ? (built as Shared & { raw: SeasonData }).raw : null);
}

const building = new Map<string, Promise<Shared>>();

/**
 * One call to sharedBoard at a time per board on this server: when a cold cache is asked by many screens at
 * once, they share one build. Outside the cached function on purpose (its arguments are its cache key).
 * personalize only reads the shared copy, so sharing the object is safe.
 */
function sharedBoardOnce(leagueSlug: string, seasonSlug: string, version: string, look: Look): Promise<Shared> {
  const key = JSON.stringify([leagueSlug, seasonSlug, version, look.source, look.fullNames]);
  let p = building.get(key);
  if (!p) {
    p = sharedBoard(leagueSlug, seasonSlug, version, look).finally(() => building.delete(key));
    building.set(key, p);
  }
  return p;
}

/**
 * The shared board, cached across all of Vercel's servers. `version` is the live draft's fingerprint,
 * so each pick makes a fresh copy; other edits (a player's info, the official mock) reach it within
 * about 20 seconds.
 */
async function sharedBoard(leagueSlug: string, seasonSlug: string, version: string, look: Look): Promise<Shared> {
  "use cache: remote";
  cacheLife({ stale: 0, revalidate: 20, expire: 120 });
  void version;
  const { data, inside } = await buildShared(leagueSlug, seasonSlug, look);
  return { data, inside };
}

/**
 * Adds what's only for this person to a shared board: a captain's list and team contacts, trades,
 * admin tools, contact info after lock (by the league's settings), and logs the visit.
 * `raw`: the full season data, when the board was built just for this request (mock drafts).
 */
async function personalize(
  built: Shared,
  viewer: Viewer,
  opts: { captainMockOf?: string; shareKey?: string },
  viaShareLink: boolean,
  raw: SeasonData | null,
): Promise<BoardData> {
  const { data: base, inside } = built;
  const { league, season, hidden, setup } = inside;
  const db = createAdminClient();
  const insider = viewer.isAdmin || viewer.captainOf.length > 0;
  const name = (id: string) => inside.names[id] ?? "";

  const [captain, tradeRows, texting, captainRows, contactRows, ownMocks] = await Promise.all([
    viewer.captainOf.length ? loadCaptainData(viewer.captainOf, inside, viewer.isAdmin ? "both" : captainsSee(league)) : null,
    insider
      ? db
          .from("trades")
          .select("id, status, from_team_id, to_team_id, created_at, trade_players(player_id, from_team_id)")
          .eq("season_id", season.id)
          .order("created_at", { ascending: false })
          .returns<
            {
              id: string;
              status: TradeView["status"];
              from_team_id: string;
              to_team_id: string;
              created_at: string;
              trade_players: { player_id: string; from_team_id: string }[];
            }[]
          >()
          .then((r) => r.data ?? [])
      : null,
    viewer.isAdmin ? textingStatus() : null,
    viewer.isAdmin
      ? db
          .from("player_contacts")
          .select("player_id, phone, email")
          .in(
            "player_id",
            inside.teams.map((t) => t.captain_player_id),
          )
          .returns<{ player_id: string; phone: string | null; email: string | null }[]>()
          .then((r) => r.data ?? [])
      : null,
    season.status === "locked" && insider ? lockedContacts(inside, viewer) : null,
    viewer.isAdmin && viewer.userId && season.status === "setup"
      ? db
          .from("personal_mocks")
          .select("id", { count: "exact", head: true })
          .eq("season_id", season.id)
          .eq("kind", "admin")
          .eq("user_id", viewer.userId)
          .then((r) => r.count ?? 0)
      : 0,
  ]);

  const trades: TradeView[] | null = tradeRows
    ? tradeRows.map((t) => ({
        id: t.id,
        status: t.status,
        fromTeamId: t.from_team_id,
        toTeamId: t.to_team_id,
        give: t.trade_players.filter((p) => p.from_team_id === t.from_team_id).map((p) => p.player_id),
        receive: t.trade_players.filter((p) => p.from_team_id === t.to_team_id).map((p) => p.player_id),
        createdAt: t.created_at,
      }))
    : null;
  const captainContacts: BoardData["captainContacts"] = captainRows
    ? (() => {
        const byPlayer = new Map(captainRows.map((r) => [r.player_id, r]));
        return [...inside.teams]
          .sort((a, b) => (a.draft_slot ?? 99) - (b.draft_slot ?? 99))
          .map((t) => ({
            teamId: t.id,
            playerId: t.captain_player_id,
            name: name(t.captain_player_id),
            phone: byPlayer.get(t.captain_player_id)?.phone ?? null,
            email: byPlayer.get(t.captain_player_id)?.email ?? null,
          }));
      })()
    : null;

  // Admins: where a waiting package deal's partners can go
  let pendingDeal = base.pendingDeal;
  if (pendingDeal && viewer.isAdmin && season.pending_deal) {
    const picks = inside.picks.map((p) => ({ overall: p.overall, round: p.round, teamId: p.team_id, playerId: p.player_id }));
    pendingDeal = { ...pendingDeal, openRounds: openRounds(buildPickOrder(setup), picks, season.pending_deal.team_id) };
  }

  // Admins looking at one captain's mock draft (or someone's own mock)
  let mock = base.mock;
  if (opts.captainMockOf) {
    if (!viewer.isAdmin) notFound();
    const { data: captains } = await db
      .from("mock_drafts")
      .select("team_order, picks, updated_at")
      .eq("season_id", season.id)
      .eq("team_id", opts.captainMockOf)
      .maybeSingle<{ team_order: string[]; picks: MockPick[]; updated_at: string }>();
    const { data: personal } = captains
      ? { data: null }
      : await db
          .from("personal_mocks")
          .select("team_order, picks, updated_at")
          .eq("season_id", season.id)
          .eq("id", opts.captainMockOf)
          .maybeSingle<{ team_order: string[]; picks: MockPick[]; updated_at: string | null }>();
    const theirs = captains ?? (personal?.picks.length ? { ...personal, updated_at: personal.updated_at ?? "" } : null);
    if (!theirs) notFound();
    const fitted = fitMock(setup, { order: theirs.team_order, picks: theirs.picks });
    mock = { board: mockBoard(setup, fitted), updatedAt: theirs.updated_at };
  }

  // Captains before the draft: their own private mock draft
  let captainMock: CaptainMockData | null = null;
  if (raw && viewer.captainOf.length && season.status === "setup" && !season.archived_at && inside.teams.length) {
    const teamId = viewer.captainOf[0];
    const { data: mine } = await db
      .from("mock_drafts")
      .select("team_order, picks")
      .eq("season_id", season.id)
      .eq("team_id", teamId)
      .maybeSingle<{ team_order: string[]; picks: MockPick[] }>();
    captainMock = await mockEditorData(league, raw, teamId, mine);
  }

  // Activity log: board views (one per visitor per half hour, so live refreshes don't flood it)
  if (!opts.captainMockOf) {
    const captainTeam = !viewer.isAdmin && viewer.captainOf[0] ? base.teams.find((t) => t.id === viewer.captainOf[0]) : null;
    await logActivity({
      leagueId: league.id,
      seasonId: season.id,
      kind: "board_view",
      actorType: viewer.isAdmin ? "admin" : captainTeam ? "captain" : "public",
      actorLabel: viewer.isAdmin ? viewer.email : captainTeam ? captainTeam.name : viaShareLink ? "Public (board link)" : null,
      actorPlayerId: !viewer.isAdmin ? captainTeam?.captainId : null,
      userId: viewer.userId,
      dedupeMinutes: 30,
    });
  }

  return {
    ...base,
    viewer: { signedIn: !!viewer.userId, isAdmin: viewer.isAdmin, captainOf: viewer.captainOf },
    captain,
    captainContacts,
    texting,
    trades,
    mock,
    captainMock,
    adminHasMock: ownMocks > 0,
    // Live updates arrive through the database's read rules, which hide private seasons from everyone but admins
    poll: hidden && !viewer.isAdmin,
    viaShareLink,
    pendingDeal,
    contacts: contactRows,
    // The clock's "now" is this request's, not the moment the shared copy was made
    clock: { ...base.clock, serverNow: Date.now() },
  };
}

/** After lock: contact info for admins and captains, by the league's settings (whose, and which kind) */
async function lockedContacts(inside: Inside, viewer: Viewer): Promise<NonNullable<BoardData["contacts"]>> {
  const { league } = inside;
  let ids = [...new Set([...inside.roster.map((r) => r.player_id), ...inside.teams.map((t) => t.captain_player_id)])];
  // League privacy setting: captains may only see their own team's contact info
  if (!viewer.isAdmin && league.captains_see_all_contacts === false) {
    const mine = new Set<string>();
    for (const t of inside.teams) if (viewer.captainOf.includes(t.id)) mine.add(t.captain_player_id);
    for (const pk of inside.picks) if (viewer.captainOf.includes(pk.current_team_id)) mine.add(pk.player_id);
    ids = ids.filter((id) => mine.has(id));
  }
  const { data: rows } = ids.length
    ? await createAdminClient()
        .from("player_contacts")
        .select("player_id, phone, email")
        .in("player_id", ids)
        .returns<{ player_id: string; phone: string | null; email: string | null }[]>()
    : { data: [] };
  // League setting: captains see phone numbers, emails, or both (admins see both)
  const shown = viewer.isAdmin ? "both" : captainsSee(league);
  return Object.fromEntries((rows ?? []).map((r) => [r.player_id, forCaptain({ phone: r.phone, email: r.email }, shown)]));
}

/**
 * The part of the board that's the same for everyone who sees it the same way (see Look), without
 * reading the request, so it can be built once and shared. `inside` is what personalize needs.
 */
async function buildShared(leagueSlug: string, seasonSlug: string, look: Look): Promise<Shared & { raw: SeasonData }> {
  // Look the season up with the server key, then decide who may see it
  const admin = createAdminClient();
  // League and season in one trip (live drafts refresh this a lot)
  const { data: row } = await admin
    .from("seasons")
    .select("*, leagues!inner(*)")
    .eq("slug", seasonSlug)
    .eq("leagues.slug", leagueSlug)
    .maybeSingle<Season & { leagues: League }>();
  if (!row) notFound();
  const { leagues: league, ...season } = row;

  const hidden = league.is_private || season.is_private;
  // Admins (and anyone let into a private season) read with the server key; everyone else as a visitor (RLS)
  const supabase = look.source === "admin" ? admin : createPublicClient();

  const data = await loadSeasonData(supabase, season);
  // League privacy: the public (not admins or captains) sees "Bob R."
  if (!look.fullNames) {
    for (const [id, p] of data.players) data.players.set(id, { ...p, last_name: lastInitial(p.last_name) });
    data.roster = data.roster.map((r) => (r.display_name ? { ...r, display_name: shortName(r.display_name) } : r));
  }
  // Start the lookups that don't depend on anything below now; each is awaited where it's used
  const officialP = data.teams.length ? loadOfficialMock(season) : Promise.resolve(null);
  const approvedP = createAdminClient()
    .from("trades")
    .select("id, from_team_id, to_team_id, created_at, trade_players(player_id, from_team_id)")
    .eq("season_id", season.id)
    .eq("status", "approved")
    .order("created_at")
    .returns<
      {
        id: string;
        from_team_id: string;
        to_team_id: string;
        created_at: string;
        trade_players: { player_id: string; from_team_id: string }[];
      }[]
    >();
  const sponsorsP = loadSponsors(supabase, league.id, season);

  const rosterIds = new Set([...data.roster.map((r) => r.player_id), ...data.teams.map((t) => t.captain_player_id)]);
  const ids = [...rosterIds];
  // Everything that only needs the season's data, in one round of trips
  const [{ data: fields }, { data: seasons }, { data: links }, { data: history }] = await Promise.all([
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
    supabase.from("seasons").select("*").eq("league_id", league.id).returns<Season[]>(),
    ids.length
      ? supabase
          .from("season_links")
          .select("season_id, player_id, partner_id")
          .in("player_id", ids)
          .returns<{ season_id: string; player_id: string; partner_id: string }[]>()
      : Promise.resolve({ data: [] as { season_id: string; player_id: string; partner_id: string }[] }),
    ids.length
      ? allRows((from, to) =>
          supabase
            .from("draft_history")
            .select("player_id, season_id, round, overall, position_id, team_name, is_captain")
            .in("player_id", ids)
            .order("player_id")
            .order("season_id")
            .range(from, to)
            .returns<
              {
                player_id: string;
                season_id: string;
                round: number | null;
                overall: number | null;
                position_id: string | null;
                team_name: string | null;
                is_captain: boolean;
              }[]
            >(),
        )
      : Promise.resolve({
          data: [] as {
            player_id: string;
            season_id: string;
            round: number | null;
            overall: number | null;
            position_id: string | null;
            team_name: string | null;
            is_captain: boolean;
          }[],
        }),
  ]);
  const teamInfo = await historyTeams(supabase, [...new Set((history ?? []).map((h) => h.season_id))]);
  const seasonOrder = [...(seasons ?? [])].sort(compareSeasons);
  const seasonIndex = new Map(seasonOrder.map((s, i) => [s.id, i]));
  const seasonName = new Map(seasonOrder.map((s) => [s.id, s.name]));

  const positionOf = new Map(data.roster.map((r) => [r.player_id, r.position_id]));
  // Imported seasons show names as written in the file
  const shownName = new Map(data.roster.filter((r) => r.display_name).map((r) => [r.player_id, r.display_name!]));
  const nameOf = (id: string) => shownName.get(id) ?? playerName(data.players.get(id));
  // A player can have more than one package deal in an imported season
  const partnerIn = new Map<string, string[]>();
  for (const l of links ?? []) {
    const key = `${l.season_id}:${l.player_id}`;
    partnerIn.set(key, [...(partnerIn.get(key) ?? []), l.partner_id]);
  }
  const partnersOf = (seasonId: string, id: string, name: (id: string) => string) => {
    const ids = partnerIn.get(`${seasonId}:${id}`);
    return ids?.length ? andList(ids.map(name).sort()) : null;
  };
  const players: Record<string, BoardPlayer> = {};
  for (const id of rosterIds) {
    const p = data.players.get(id);
    if (!p) continue;
    players[id] = {
      id,
      name: nameOf(id),
      firstName: p.first_name,
      sortKey: nameKey(p.first_name, p.last_name, nameSortOf(league)),
      // League setting: no photos on draft boards
      photoPath: league.show_photos === false ? null : p.photo_path,
      positionId: season.positions_enabled ? (positionOf.get(id) ?? null) : null,
      info: (fields ?? [])
        .filter((f) => p.field_values[f.id] !== undefined && p.field_values[f.id] !== "")
        .map((f) => ({ label: f.name, value: String(p.field_values[f.id]) })),
      partner: partnersOf(season.id, id, nameOf),
      // Only drafts before this one (a past season's board shows what was known going into it)
      history: (history ?? [])
        .filter((h) => h.player_id === id && (seasonIndex.get(h.season_id) ?? 0) < (seasonIndex.get(season.id) ?? 0))
        // Most recent first
        .sort((a, b) => (seasonIndex.get(b.season_id) ?? 0) - (seasonIndex.get(a.season_id) ?? 0))
        .map((h) => ({
          seasonId: h.season_id,
          season: seasonName.get(h.season_id) ?? "",
          round: h.round,
          overall: h.overall,
          positionId: h.position_id,
          team: h.team_name,
          captain: h.team_name ? (teamInfo.get(`${h.season_id}:${h.team_name}`)?.captain ?? null) : null,
          champion: !!h.team_name && !!teamInfo.get(`${h.season_id}:${h.team_name}`)?.champion,
          wasCaptain: h.is_captain,
          partner: partnersOf(h.season_id, id, (pid) => playerName(data.players.get(pid))),
        })),
    };
  }

  const started = data.teams.length > 0 && data.teams.every((t) => t.draft_slot);
  const picks = data.picks.map((p) => ({
    overall: p.overall,
    round: p.round,
    teamId: p.team_id,
    playerId: p.player_id,
    dealOf: p.deal_of,
  }));
  let board: Board | null = null;
  let locked: BoardData["locked"] = [];
  if (started) {
    board = buildBoard(data.setup, picks);
  } else if (data.teams.length) {
    // Preview before the draft: teams alphabetically, no picks yet
    const byName = [...data.teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => t.id);
    const shape = buildBoard({ ...data.setup, teams: data.setup.teams.map((t) => ({ ...t, draftSlot: byName.indexOf(t.id) + 1 })) }, []);
    // No draft order yet, so nobody has a spot: the board stays empty (captains and
    // package deals land in their rounds once the draft starts and the order is set)
    locked = shape.grid
      .flat()
      .filter((c) => c.playerId && c.marker)
      .map((c) => ({ teamId: c.teamId, playerId: c.playerId!, round: c.round, marker: c.marker! }));
    board = { ...shape, grid: shape.grid.map((row) => row.map((c) => ({ ...c, playerId: null, marker: null }))) };
  }
  // The official mock (a promoted personal mock, or the season's own); private details stay server-side
  const mockRow = await officialP;
  const mock = mockRow
    ? { board: mockBoard(data.setup, { order: mockRow.team_order, picks: mockRow.picks }), updatedAt: mockRow.updated_at }
    : null;
  const officialMock = mock;

  const clock = season.status === "drafting" && started ? currentSlot(buildPickOrder(data.setup), picks) : null;
  // A package deal waiting on an admin freezes the draft
  const pending = started && season.status === "drafting" ? season.pending_deal : null;
  const pickable = clock && !pending ? availablePlayers(data.setup, picks, clock.teamId) : [];
  const pendingDeal: BoardData["pendingDeal"] = pending
    ? {
        teamName: data.teams.find((t) => t.id === pending.team_id)?.name ?? "",
        player: playerName(data.players.get(pending.player_id)),
        partners: pending.partner_ids.map((id) => ({ id, name: playerName(data.players.get(id)) })),
        // Admins only (personalize)
        openRounds: [],
      }
    : null;

  // Approved trades for everyone (the trades table itself is only for captains and admins)
  const { data: approved } = await approvedP;
  const pickOf = new Map(data.picks.map((p) => [p.player_id, p.overall]));
  const teamName = new Map(data.teams.map((t) => [t.id, t.name]));
  const tradeHistory: TradeSummary[] = (approved ?? []).map((t) => {
    // Spots were swapped earliest-for-earliest, so each side's players now sit in the other side's old spots, in order
    const byPick = (ids: string[]) => [...ids].sort((x, y) => (pickOf.get(x) ?? 0) - (pickOf.get(y) ?? 0));
    const gave = byPick(t.trade_players.filter((p) => p.from_team_id === t.from_team_id).map((p) => p.player_id));
    const got = byPick(t.trade_players.filter((p) => p.from_team_id === t.to_team_id).map((p) => p.player_id));
    return {
      id: t.id,
      teamA: teamName.get(t.from_team_id) ?? "",
      teamB: teamName.get(t.to_team_id) ?? "",
      swaps: gave.map((a, i) => ({
        a: { id: a, pick: got[i] ? (pickOf.get(got[i]) ?? null) : null },
        b: { id: got[i], pick: pickOf.get(a) ?? null },
      })),
      approvedAt: t.created_at,
    };
  });

  // Before the order is set, captains and package deals are still "Undrafted"
  const drafted = started
    ? new Set([
        ...data.picks.map((p) => p.player_id),
        ...data.deals.map((d) => d.player_id),
        ...(season.captain_on_team ? data.teams.map((t) => t.captain_player_id) : []),
      ])
    : new Set<string>();

  // xRank and Average pick only mean something once some of this season's players were drafted before
  const pickHistory = Object.values(players).some((p) => p.history.some((h) => h.overall));
  const xrank =
    pickHistory && data.teams.length
      ? await computeXRanks(
          supabase,
          season.id,
          data,
          new Map(
            Object.values(players).map((p) => [
              p.id,
              p.history.map((h) => ({
                seasonId: h.seasonId,
                round: h.round,
                overall: h.overall,
                wasCaptain: h.wasCaptain,
                partner: !!h.partner,
              })),
            ]),
          ),
          new Map(Object.values(players).map((p) => [p.id, p.sortKey])),
          officialMock,
          mockRow?.picks ?? null,
        )
      : {};

  const teamDefaults = defaultTeamNamesById(data.teams, (id) => data.players.get(id));
  const shared: BoardData = {
    version: boardFingerprint(
      season,
      data.picks,
      data.teams.map((t) => ({ ...t, name: t.custom_name ? t.name : null })),
    ),
    league: { name: league.name, slug: league.slug, homepageUrl: league.homepage_url, logoUrl: photoUrl(season.logo_path) },
    season: {
      id: season.id,
      name: season.name,
      slug: season.slug,
      status: season.status,
      archived: !!season.archived_at,
      historical: season.is_historical,
      linkUrl: season.link_url,
      dates: seasonDates(season),
      championTeamId: season.status === "locked" ? (season.champion_team_id ?? null) : null,
      tradeApproval: tradeApprovalOf(season),
    },
    teams: data.teams.map((t) => ({
      id: t.id,
      name: t.name,
      customName: t.custom_name ? t.name : "",
      defaultName: teamDefaults.get(t.id)!,
      captainId: t.captain_player_id,
      slot: t.draft_slot,
    })),
    board,
    preview: !started,
    players,
    positions: data.positions.map((p) => ({ id: p.id, name: p.name, color: p.color })),
    fields: (fields ?? []).map((f) => ({ id: f.id, name: f.name, type: f.type, options: f.options, sortable: !!f.sortable })),
    available: data.roster
      .map((r) => r.player_id)
      .filter((id) => !drafted.has(id))
      .sort((a, b) => (players[a]?.sortKey ?? "").localeCompare(players[b]?.sortKey ?? "")),
    currentTeam: Object.fromEntries(data.picks.map((p) => [p.player_id, p.current_team_id])),
    // Filled in per person by personalize
    viewer: { signedIn: false, isAdmin: false, captainOf: [] },
    pickable,
    captain: null,
    captainContacts: null,
    texting: null,
    locked,
    trades: null,
    mock,
    captainMock: null,
    isPrivate: hidden,
    pickHistory,
    xrank,
    adminHasMock: false,
    // Live updates arrive through the database's read rules, which hide private seasons from everyone but admins
    poll: false,
    viaShareLink: false,
    pendingDeal,
    sponsors: (await sponsorsP).map(toSponsor),
    tradeHistory,
    contacts: null,
    earlierSeasons: seasonOrder
      .filter((s) => (seasonIndex.get(s.id) ?? 0) < (seasonIndex.get(season.id) ?? 0) && !s.is_private)
      .reverse()
      .map((s) => ({ id: s.id, name: s.name })),
    // Server time, so every screen counts down the same even if a phone's clock is off
    clock: {
      pickSeconds: season.pick_seconds,
      deadline: season.clock_deadline,
      pausedMs: season.clock_paused_ms,
      serverNow: Date.now(),
      held: !!season.picks_paused,
    },
  };
  const names = Object.fromEntries([...data.players].map(([id, p]) => [id, playerName(p)]));
  return {
    data: shared,
    inside: {
      league,
      season,
      hidden,
      setup: data.setup,
      teams: data.teams,
      picks: data.picks,
      deals: data.deals,
      roster: data.roster,
      names,
    },
    raw: data,
  };
}

/**
 * A captain's private extras. Read with the server key after getViewer has
 * confirmed who they captain; never part of the public board.
 */
async function loadCaptainData(teamIds: string[], data: Inside, shown: ContactShown): Promise<CaptainData> {
  const db = createAdminClient();
  // Everyone on the captain's team(s): captain, package deals, picks (after trades)
  const members = new Set<string>();
  for (const t of data.teams) if (teamIds.includes(t.id)) members.add(t.captain_player_id);
  for (const d of data.deals) if (teamIds.includes(d.team_id)) members.add(d.player_id);
  for (const p of data.picks) if (teamIds.includes(p.current_team_id)) members.add(p.player_id);

  const [{ data: ranks }, { data: contacts }] = await Promise.all([
    db
      .from("priority_lists")
      .select("team_id, player_id, rank")
      .in("team_id", teamIds)
      .order("rank")
      .returns<{ team_id: string; player_id: string; rank: number }[]>(),
    // Teammates' contact info is only shared once the results are final (locked)
    members.size && data.season.status === "locked"
      ? db
          .from("player_contacts")
          .select("player_id, phone, email")
          .in("player_id", [...members])
          .returns<{ player_id: string; phone: string | null; email: string | null }[]>()
      : Promise.resolve({ data: [] as { player_id: string; phone: string | null; email: string | null }[] }),
  ]);
  const lists: Record<string, string[]> = Object.fromEntries(teamIds.map((id) => [id, []]));
  for (const r of ranks ?? []) lists[r.team_id]?.push(r.player_id);
  const picks = data.picks.map((p) => ({ overall: p.overall, round: p.round, teamId: p.current_team_id, playerId: p.player_id }));
  return {
    lists,
    eligible: Object.fromEntries(teamIds.map((id) => [id, availablePlayers(data.setup, picks, id)])),
    contacts: Object.fromEntries((contacts ?? []).map((c) => [c.player_id, forCaptain({ phone: c.phone, email: c.email }, shown)])),
    setup: data.season.status === "drafting" ? data.setup : undefined,
  };
}

/** "A", "A and B", "A, B and C" */
function andList(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** A season's private board link token, if one was made */
export async function shareTokenOf(seasonId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("season_share_links")
    .select("token")
    .eq("season_id", seasonId)
    .maybeSingle<{ token: string }>();
  return data?.token ?? null;
}
