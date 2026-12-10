import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { compareSeasons } from "@/lib/seasons";
import type { Position, Season } from "@/lib/types";
import { SeasonsList } from "./seasons/seasons-list";
import { displayUrl } from "@/lib/url";

export default function LeagueDashboardPage({ params }: PageProps<"/admin/[league]">) {
  return (
    <Suspense fallback={<Page title="League">Loading…</Page>}>
      <LeagueDashboard params={params} />
    </Suspense>
  );
}

async function LeagueDashboard({ params }: { params: PageProps<"/admin/[league]">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase, role } = await requireLeagueAdmin(slug);
  // Seasons whose end month is over move to Past (and finished drafts get locked)
  await createAdminClient().rpc("auto_archive_seasons", { p_league: league.id });

  const [{ data: positions }, { count: playerCount }, { data: seasons, count: seasonCount }, { count: adminCount }] = await Promise.all([
    supabase.from("positions").select("*").eq("league_id", league.id).order("sort_order").returns<Position[]>(),
    supabase.from("players").select("id", { count: "exact", head: true }).eq("league_id", league.id),
    supabase.from("seasons").select("*", { count: "exact" }).eq("league_id", league.id).returns<Season[]>(),
    supabase.from("league_admins").select("user_id", { count: "exact", head: true }).eq("league_id", league.id),
  ]);

  const settingsSummary = [
    `${league.team_count} teams`,
    `${league.rounds} rounds`,
    league.format === "snake" ? "Snake" : "Linear",
    league.reverse_final_round && "final round reversed",
    league.positions_enabled && positions?.length
      ? positions.map((p) => `${p.roster_count} ${p.name}`).join(", ")
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const allSeasons = [...(seasons ?? [])].sort(compareSeasons);
  const activeCount = allSeasons.filter((s) => !s.archived_at && !s.is_historical).length;

  return (
    <Page title={league.name} back={{ href: "/admin", label: "Your leagues" }}>
      {league.homepage_url && (
        <a href={league.homepage_url} target="_blank" rel="noreferrer" className="-mt-4 block text-sm text-emerald-700 hover:underline dark:text-emerald-400">
          {displayUrl(league.homepage_url)} ↗
        </a>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile href={`/admin/${league.slug}/admins`} title="Admins" icon="🔑">
          {adminCount ?? 1} admin{adminCount === 1 ? "" : "s"} · you&apos;re {role === "owner" ? "an owner" : "an admin"}
        </Tile>
        <Tile href={`/admin/${league.slug}/settings`} title="Settings" icon="⚙️">
          {settingsSummary}
        </Tile>
        <Tile href={`/admin/${league.slug}/players`} title="Players" icon="👥">
          {playerCount ? `${playerCount} players` : "Add your players and their info"}
        </Tile>
        <Tile href={`/admin/${league.slug}/seasons/new`} title="Seasons" icon="🏐">
          {seasonCount ? `${activeCount} active · ${seasonCount} total · + New season` : "+ Create your first season"}
        </Tile>
      </div>
      <SeasonsList league={league} seasons={allSeasons} supabase={supabase} />
    </Page>
  );
}

function Tile({ href, title, icon, soon, children }: { href?: string; title: string; icon: string; soon?: boolean; children: ReactNode }) {
  const body = (
    <>
      <span className="flex items-center justify-between">
        <span className="text-lg font-semibold">
          <span aria-hidden className="mr-2">{icon}</span>
          {title}
        </span>
        {soon && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-500 dark:bg-neutral-800">Next up</span>}
      </span>
      <span className="mt-2 block text-sm text-neutral-500">{children}</span>
    </>
  );
  const base = "block rounded-xl border p-4 transition";
  return href ? (
    <Link href={href} className={`${base} border-neutral-200 hover:border-emerald-500 dark:border-neutral-800`}>
      {body}
    </Link>
  ) : (
    <div className={`${base} border-dashed border-neutral-300 opacity-70 dark:border-neutral-700`}>{body}</div>
  );
}
