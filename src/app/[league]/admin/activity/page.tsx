import Link from "next/link";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { ACTIVITY_KINDS, MOCK_KINDS, PLAYER_KINDS } from "@/lib/activity";
import type { Change } from "@/lib/setting-changes";
import { actorName, kindLabel, type ActorLookup } from "@/lib/activity-names";
import { accountFullName } from "@/lib/account-name";
import { defaultTeamNamesById, playerName } from "@/lib/seasons";
import { requireLeagueAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata = { title: "Activity" };

const KEEP_DAYS = 90;
/** Who did it */
const WHO: Record<string, { label: string; actor?: string }> = {
  all: { label: "Everyone" },
  admin: { label: "Admins", actor: "admin" },
  captain: { label: "Captains", actor: "captain" },
  public: { label: "Public", actor: "public" },
  guest: { label: "Mock links", actor: "guest" },
};

/** What they did */
const WHAT: Record<string, { label: string; kinds?: string[] }> = {
  all: { label: "Everything" },
  views: { label: "Board views", kinds: ["board_view"] },
  signins: { label: "Sign-ins", kinds: ["captain_login", "admin_login"] },
  picks: { label: "Picks", kinds: ["pick", "auto_pick"] },
  trades: { label: "Trades", kinds: ["trade_proposed", "trade_answered", "trade_reviewed"] },
  mock: { label: "Mock drafts", kinds: MOCK_KINDS },
  queue: { label: "Priority lists", kinds: ["queue_update"] },
  names: { label: "Team names", kinds: ["team_rename"] },
  draft: {
    label: "Draft",
    kinds: ["draft_started", "draft_reset", "draft_locked", "captain_links_sent", "board_link_sent", "board_link_reset"],
  },
  players: { label: "Players", kinds: PLAYER_KINDS },
  setup: {
    label: "Settings",
    kinds: ["league_settings_saved", "season_settings_saved", "captains_edited", "roster_edited", "season_visibility"],
  },
};

interface Row {
  id: number;
  at: string;
  kind: string;
  actor_type: string;
  actor_label: string | null;
  season_id: string | null;
  user_id: string | null;
  ip: string | null;
  user_agent: string | null;
  place: string | null;
  detail: Record<string, unknown> | null;
}

/** Who's been using the league: captain sign-ins, picks, trades, mock drafts, admin actions and board views. */
export default function ActivityPage({ params, searchParams }: PageProps<"/[league]/admin/activity">) {
  return (
    <Suspense fallback={<Page title="Activity">Loading…</Page>}>
      <Activity params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Activity({ params, searchParams }: Pick<PageProps<"/[league]/admin/activity">, "params" | "searchParams">) {
  const { league: slug } = await params;
  const { who: rawWho, what: rawWhat } = await searchParams;
  const who = typeof rawWho === "string" && rawWho in WHO ? rawWho : "all";
  const what = typeof rawWhat === "string" && rawWhat in WHAT ? rawWhat : "all";
  const { league } = await requireLeagueAdmin(slug);
  const { week, seasons, rows, error, lookup } = await loadActivity(league.id, who, what);
  const seasonName = new Map((seasons ?? []).map((s) => [s.id, s.name]));

  const w = week ?? [];
  const stats = [
    { label: "Board views", value: w.filter((r) => r.kind === "board_view").length },
    { label: "Visitors", value: new Set(w.filter((r) => r.kind === "board_view" && r.ip).map((r) => r.ip)).size },
    { label: "Captain sign-ins", value: w.filter((r) => r.kind === "captain_login").length },
    { label: "Picks", value: w.filter((r) => r.kind === "pick" || r.kind === "auto_pick").length },
  ];

  return (
    <Page title="Activity" back={{ href: `/${league.slug}/admin`, label: league.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        Who&apos;s been using {league.name}: board views, captain sign-ins, picks, trades, mock drafts and admin actions. Board views count
        once per visitor every half hour. Kept for {KEEP_DAYS} days.
      </p>
      {error && <p className="text-sm text-amber-700">Activity isn&apos;t set up yet. Try again in a minute.</p>}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Last 7 days</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg bg-neutral-100 p-3 dark:bg-neutral-900">
              <div className="text-xs text-neutral-500">{s.label}</div>
              <div className="text-2xl font-bold">{s.value}</div>
            </div>
          ))}
        </div>
      </section>
      <FilterRow label="Who" options={WHO} current={who} href={(k) => filterHref(k, what)} />
      <FilterRow label="What" options={WHAT} current={what} href={(k) => filterHref(who, k)} />
      {rows?.length ? (
        <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
          {rows.map((r) => {
            // "Jamie Rivera (captain)" when we know who it was; the role is then in the name
            const named = actorName(r, lookup);
            return (
              <li key={r.id} className="space-y-0.5 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span>
                    <span className="font-medium">{named ?? r.actor_label ?? (r.actor_type === "public" ? "Public" : r.actor_type)}</span>{" "}
                    <span className="text-neutral-600 dark:text-neutral-300">{kindLabel(ACTIVITY_KINDS[r.kind] ?? r.kind, !!named)}</span>
                    {describe(r) && <span className="text-neutral-600 dark:text-neutral-300">: {describe(r)}</span>}
                  </span>
                  <time
                    dateTime={r.at}
                    className="text-xs text-neutral-500"
                    title={new Date(r.at).toLocaleString("en-US", { timeZone: "America/New_York" })}
                  >
                    {when(r.at)}
                  </time>
                </div>
                {changesOf(r).length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-5 text-sm text-neutral-600 dark:text-neutral-300">
                    {changesOf(r).map((c, i) => (
                      <li key={i}>
                        {c.label}: {c.from} <span aria-label="to">→</span> {c.to}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="text-xs text-neutral-500">
                  {[
                    r.season_id ? seasonName.get(r.season_id) : null,
                    named || r.actor_type === "public" || r.actor_type === "system" ? null : badge(r.actor_type),
                    // RecDraft's own picks: where the request came from isn't theirs
                    ...(r.actor_type === "system" ? [] : [r.place, device(r.user_agent), r.ip]),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        !error && <p className="text-neutral-500">Nothing yet. Activity shows up here as people use the league.</p>
      )}
    </Page>
  );
}

/** The league's activity (and a clean-out of anything past 90 days) */
async function loadActivity(leagueId: string, who: string, what: string) {
  const now = Date.now();
  const db = createAdminClient();

  // Keep it to the last 90 days
  await db
    .from("activity_log")
    .delete()
    .eq("league_id", leagueId)
    .lt("at", new Date(now - KEEP_DAYS * 864e5).toISOString());

  const weekAgo = new Date(now - 7 * 864e5).toISOString();
  const [{ data: week }, { data: seasons }] = await Promise.all([
    db
      .from("activity_log")
      .select("kind, ip, actor_type")
      .eq("league_id", leagueId)
      .gte("at", weekAgo)
      .limit(5000)
      .returns<Pick<Row, "kind" | "ip" | "actor_type">[]>(),
    db.from("seasons").select("id, name").eq("league_id", leagueId).returns<{ id: string; name: string }[]>(),
  ]);
  let q = db.from("activity_log").select("*").eq("league_id", leagueId).order("at", { ascending: false }).limit(300);
  const kinds = WHAT[what].kinds;
  const actor = WHO[who].actor;
  if (kinds) q = q.in("kind", kinds);
  if (actor) q = q.eq("actor_type", actor);
  const { data: rows, error } = await q.returns<Row[]>();
  return { week, seasons, rows, error, lookup: await loadActorLookup(db, leagueId, rows ?? []) };
}

/** What the rows need to name captains and admins: their teams, linked players and names. */
async function loadActorLookup(db: ReturnType<typeof createAdminClient>, leagueId: string, rows: Row[]): Promise<ActorLookup> {
  const seasonIds = [...new Set(rows.filter((r) => r.actor_type === "captain" && r.season_id).map((r) => r.season_id!))];
  const guestSeasons = [...new Set(rows.filter((r) => r.actor_type === "guest" && r.season_id).map((r) => r.season_id!))];
  const { data: links } = guestSeasons.length
    ? await db
        .from("mock_draft_links")
        .select("season_id, name, email, phone")
        .in("season_id", guestSeasons)
        .returns<{ season_id: string; name: string | null; email: string | null; phone: string | null }[]>()
    : { data: [] };
  const [{ data: teams }, { data: admins }] = await Promise.all([
    seasonIds.length
      ? db
          .from("teams")
          .select("id, season_id, name, captain_player_id")
          .in("season_id", seasonIds)
          .returns<{ id: string; season_id: string; name: string | null; captain_player_id: string }[]>()
      : Promise.resolve({ data: [] as { id: string; season_id: string; name: string | null; captain_player_id: string }[] }),
    db
      .from("league_admins")
      .select("user_id, player_id")
      .eq("league_id", leagueId)
      .not("player_id", "is", null)
      .returns<{ user_id: string; player_id: string }[]>(),
  ]);
  const loggedCaptains = rows.map((r) => r.detail?.actor_player_id).filter((id): id is string => typeof id === "string");
  const playerIds = [
    ...new Set([...(teams ?? []).map((t) => t.captain_player_id), ...(admins ?? []).map((a) => a.player_id), ...loggedCaptains]),
  ];
  const { data: players } = playerIds.length
    ? await db
        .from("players")
        .select("id, first_name, last_name")
        .in("id", playerIds)
        .returns<{ id: string; first_name: string; last_name: string }[]>()
    : { data: [] as { id: string; first_name: string; last_name: string }[] };
  const playerById = new Map((players ?? []).map((p) => [p.id, p]));

  const teamsBySeason: ActorLookup["teamsBySeason"] = new Map();
  for (const seasonId of seasonIds) {
    const own = (teams ?? []).filter((t) => t.season_id === seasonId);
    const defaults = defaultTeamNamesById(own, (id) => playerById.get(id));
    teamsBySeason.set(
      seasonId,
      own.map((t) => ({ names: [t.name ?? "", defaults.get(t.id) ?? ""], captainPlayerId: t.captain_player_id })),
    );
  }
  // Names on admins' logins (Supabase Auth, server key only), for admins who aren't linked to a player
  const linked = new Set((admins ?? []).map((a) => a.user_id));
  const adminUsers = [
    ...new Set(rows.filter((r) => r.actor_type === "admin" && r.user_id && !linked.has(r.user_id)).map((r) => r.user_id!)),
  ];
  const adminNames = new Map<string, string>();
  await Promise.all(
    adminUsers.map(async (id) => {
      const name = accountFullName((await db.auth.admin.getUserById(id)).data.user);
      if (name) adminNames.set(id, name);
    }),
  );
  return {
    teamsBySeason,
    playerNames: new Map((players ?? []).map((p) => [p.id, playerName(p)])),
    adminPlayer: new Map((admins ?? []).map((a) => [a.user_id, a.player_id])),
    adminNames,
    mockLinks: new Map((links ?? []).map((l) => [l.season_id, l])),
  };
}

const badge = (t: string) => ({ public: "Public", captain: "Captain", admin: "Admin", guest: "Mock link" })[t] ?? t;

const filterHref = (who: string, what: string) => {
  const q = new URLSearchParams();
  if (who !== "all") q.set("who", who);
  if (what !== "all") q.set("what", what);
  return q.size ? `?${q}` : "?";
};

/** One row of filter pills, split evenly over lines (5 + 5, never one left alone) */
function FilterRow({
  label,
  options,
  current,
  href,
}: {
  label: string;
  options: Record<string, { label: string }>;
  current: string;
  href: (key: string) => string;
}) {
  return (
    <nav aria-label={label} className="space-y-1">
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      {/* Rows split evenly (11 → 4, 4, 3), at most 5 across */}
      <div
        className="grid gap-1.5 text-center text-xs sm:text-sm"
        style={{ gridTemplateColumns: `repeat(${evenColumns(Object.keys(options).length)}, minmax(0, 1fr))` }}
      >
        {Object.entries(options).map(([key, v]) => (
          <Link
            key={key}
            href={href(key)}
            className={`flex items-center justify-center rounded-full border px-1.5 py-1 leading-tight ${
              key === current
                ? "border-emerald-500 bg-emerald-50 font-medium dark:bg-emerald-950/40"
                : "border-neutral-300 dark:border-neutral-700"
            }`}
          >
            {v.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** "Draft order: Random → Fixed" lines saved with settings changes */
function changesOf(r: Row): Change[] {
  const c = r.detail?.changes;
  return Array.isArray(c) ? (c as Change[]).filter((x) => x && typeof x.label === "string") : [];
}

function describe(r: Row) {
  const d = r.detail ?? {};
  if (r.kind === "pick") return `${d.player ?? ""}${d.overall ? ` (#${d.overall})` : ""}${d.team ? ` for ${d.team}` : ""}`;
  if (r.kind === "auto_pick")
    return `${d.player ?? ""}${d.overall ? ` (#${d.overall})` : ""}${d.team ? ` for ${d.team}` : ""}${d.why ? ` (${d.why})` : ""}`;
  if (r.kind === "team_rename") return d.name ? `“${d.name}”` : "back to the default name";
  if (r.kind === "trade_answered") return d.accepted ? "accepted" : "declined";
  if (r.kind === "trade_reviewed") return d.approved ? "approved" : "denied";
  if (r.kind === "season_visibility" && "private" in d) return d.private ? "private" : "public";
  if (r.kind === "own_mock_invited" && typeof d.name === "string") return d.resent ? `${d.name} (resent)` : d.name;
  if ((r.kind === "official_mock_set" || r.kind === "official_mock_unset") && typeof d.name === "string") return d.name;
  if (r.kind === "mock_trusted" && typeof d.name === "string") return `${d.name}: ${d.trusted ? "trusted" : "not trusted"}`;
  if (r.kind === "board_link_sent" && typeof d.count === "number") return `to ${d.count} ${d.count === 1 ? "person" : "people"}`;
  if (["player_added", "player_edited", "player_removed", "player_photo"].includes(r.kind) && typeof d.name === "string") {
    if (r.kind === "player_photo" && d.removed) return `${d.name} (removed)`;
    if (r.kind === "player_removed" && d.kept) return `${d.name} (personal info only; kept in past drafts)`;
    return d.name;
  }
  if (r.kind === "players_merged" && typeof d.name === "string") return `${d.merged} into ${d.name}`;
  if (r.kind === "players_imported") {
    const list = (x: unknown) => (Array.isArray(x) && x.length ? `: ${x.join(", ")}` : "");
    return [d.added ? `${d.added} added${list(d.names)}` : "", d.updated ? `${d.updated} updated${list(d.updatedNames)}` : ""]
      .filter(Boolean)
      .join(" · ");
  }
  if (r.kind === "players_active" && Array.isArray(d.names)) return `${d.active ? "Active" : "Inactive"}: ${d.names.join(", ")}`;
  if (r.kind === "season_removed" && typeof d.name === "string") return d.name;
  if (r.kind === "queue_update") return `${d.count} player${d.count === 1 ? "" : "s"}`;
  return "";
}

/** "3m ago", "5h ago", or a date */
function when(at: string) {
  const mins = Math.round((Date.now() - new Date(at).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

/** A rough device from the browser's user agent */
function device(ua: string | null) {
  if (!ua) return null;
  const os = /iPhone|iPad/.test(ua)
    ? "iPhone"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "Mac"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /CriOS|Chrome\//.test(ua)
      ? "Chrome"
      : /FxiOS|Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : null;
  return [browser, os].filter(Boolean).join(" on ") || null;
}

/** Columns so wrapped rows come out as even as they can, at most 5 across */
function evenColumns(n: number) {
  const rows = Math.ceil(n / 5);
  return Math.ceil(n / rows);
}
