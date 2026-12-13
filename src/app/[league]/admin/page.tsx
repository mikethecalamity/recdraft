import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { possibleDuplicates } from "@/lib/duplicates";
import { createAdminClient } from "@/lib/supabase/server";
import { compareSeasons } from "@/lib/seasons";
import type { Position, Season } from "@/lib/types";
import { SeasonsList } from "./seasons/seasons-list";
import { LeaguePrivacyButton } from "./league-privacy";
import { displayUrl } from "@/lib/url";

export async function generateMetadata({ params }: PageProps<"/[league]/admin">): Promise<Metadata> {
  return leagueTitle(params, "Admin");
}

export default function LeagueDashboardPage({ params }: PageProps<"/[league]/admin">) {
  return (
    <Suspense fallback={<Page title="League">Loading…</Page>}>
      <LeagueDashboard params={params} />
    </Suspense>
  );
}

async function LeagueDashboard({ params }: { params: PageProps<"/[league]/admin">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase, role } = await requireLeagueAdmin(slug);
  // Seasons whose end month is over move to Past (and finished drafts get locked)
  await createAdminClient().rpc("auto_archive_seasons", { p_league: league.id });

  const [{ data: positions }, { data: players }, { data: seasons }, { count: adminCount }] = await Promise.all([
    supabase.from("positions").select("*").eq("league_id", league.id).order("sort_order").returns<Position[]>(),
    supabase
      .from("players")
      .select("id, slug, first_name, last_name")
      .eq("league_id", league.id)
      .returns<{ id: string; slug: string; first_name: string; last_name: string }[]>(),
    supabase.from("seasons").select("*").eq("league_id", league.id).returns<Season[]>(),
    supabase.from("league_admins").select("user_id", { count: "exact", head: true }).eq("league_id", league.id),
  ]);

  const playerCount = players?.length ?? 0;
  const duplicates = (await possibleDuplicates(supabase, league.id, players ?? [])).length;

  const settingsSummary = [
    `${league.team_count} teams`,
    `${league.rounds} rounds`,
    league.format === "snake" ? "Snake" : "Linear",
    league.reverse_final_round && "final round reversed",
    league.positions_enabled && positions?.length ? positions.map((p) => `${p.roster_count || "any"} ${p.name}`).join(", ") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const allSeasons = [...(seasons ?? [])].sort(compareSeasons);

  return (
    <Page
      title={league.name}
      back={{ href: "/admin", label: "Your leagues" }}
      actions={<LeaguePrivacyButton slug={league.slug} isPrivate={league.is_private} />}
    >
      {(league.homepage_url || league.is_private) && (
        <div className="-mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {league.homepage_url && (
            <a
              href={league.homepage_url}
              target="_blank"
              rel="noreferrer"
              className="text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {displayUrl(league.homepage_url)} ↗
            </a>
          )}
          {league.is_private && <span className="text-amber-700 dark:text-amber-400">🔒 Private: only admins can see this league</span>}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile href={`/${league.slug}/admin/admins`} title="Admins" icon="🔑">
          {adminCount ?? 1} admin{adminCount === 1 ? "" : "s"} · you&apos;re {role === "owner" ? "an owner" : "an admin"}
        </Tile>
        <Tile href={`/${league.slug}/admin/settings`} title="Settings" icon="⚙️">
          {settingsSummary}
        </Tile>
        <Tile
          href={`/${league.slug}/admin/players`}
          title="Players"
          icon="👥"
          warning={duplicates ? `${duplicates} possible duplicate${duplicates === 1 ? "" : "s"} to check in Merge & fix` : undefined}
        >
          {playerCount ? `${playerCount} players` : "Add your players and their info"}
          {duplicates > 0 && (
            <span className="text-amber-600 dark:text-amber-400">
              {" "}
              · {duplicates} possible duplicate{duplicates === 1 ? "" : "s"}
            </span>
          )}
        </Tile>
        {/* Just a summary: new seasons are added from "+ New season" in the list below */}
        <Tile href={`/${league.slug}/analytics`} title="Analytics" icon="📊">
          Records, champions and trends from your drafts
        </Tile>
        <Tile href={`/${league.slug}/admin/mock-drafts`} title="Mock drafts" icon="🧩">
          The official mock and captains&apos; own practice drafts
        </Tile>
        <Tile href={`/${league.slug}/admin/activity`} title="Activity" icon="📈">
          Who&apos;s using the league: views, sign-ins and picks
        </Tile>
      </div>
      <SeasonsList league={league} seasons={allSeasons} supabase={supabase} />
    </Page>
  );
}

function Tile({
  href,
  title,
  icon,
  soon,
  warning,
  children,
}: {
  href?: string;
  title: string;
  icon: string;
  soon?: boolean;
  /** Shows a yellow ⚠ with this as its tooltip */
  warning?: string;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="flex items-center justify-between">
        <span className="text-lg font-semibold">
          <span aria-hidden className="mr-2">
            {icon}
          </span>
          {title}
        </span>
        {soon && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-500 dark:bg-neutral-800">Next up</span>}
        {warning && (
          <span title={warning} aria-label={warning} className="text-amber-500">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
              <path d="M12 2.5c.6 0 1.1.3 1.4.8l9 15.6c.6 1-.2 2.3-1.4 2.3H3c-1.2 0-2-1.3-1.4-2.3l9-15.6c.3-.5.8-.8 1.4-.8Zm0 6c-.6 0-1 .4-1 1v4.8c0 .6.4 1 1 1s1-.4 1-1V9.5c0-.6-.4-1-1-1Zm0 8.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z" />
            </svg>
          </span>
        )}
      </span>
      <span className="mt-2 block text-sm text-neutral-500">{children}</span>
    </>
  );
  const base = "block rounded-xl border p-4 transition";
  return href ? (
    <Link href={href} className={`${base} border-neutral-200 hover:border-emerald-500 dark:border-neutral-800`}>
      {body}
    </Link>
  ) : soon ? (
    <div className={`${base} border-dashed border-neutral-300 opacity-70 dark:border-neutral-700`}>{body}</div>
  ) : (
    <div className={`${base} border-neutral-200 dark:border-neutral-800`}>{body}</div>
  );
}
