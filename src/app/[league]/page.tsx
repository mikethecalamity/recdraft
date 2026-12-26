import { Icon } from "@/components/icon";
import type { Metadata } from "next";
import { PrintRosters } from "@/components/print-rosters";
import { latestLockedSeason } from "@/lib/latest-season";
import { leagueTitle } from "@/lib/titles";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PagedList } from "@/components/pager";
import { SponsorStrip } from "@/components/sponsor-strip";
import { StatusBadge } from "@/components/status-badge";
import { loadSponsors, toSponsor } from "@/lib/sponsors";
import { compareSeasons, seasonDates } from "@/lib/seasons";
import { createClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/[league]">): Promise<Metadata> {
  return leagueTitle(params, "Seasons");
}

export default function LeaguePage({ params }: PageProps<"/[league]">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-10">
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <LeagueBoards params={params} />
      </Suspense>
    </main>
  );
}

async function LeagueBoards({ params }: { params: PageProps<"/[league]">["params"] }) {
  const { league: slug } = await params;
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("*").eq("slug", slug).maybeSingle<League>();
  if (!league) notFound();
  const [{ data }, sponsors] = await Promise.all([
    supabase.from("seasons").select("*").eq("league_id", league.id).returns<Season[]>(),
    loadSponsors(supabase, league.id),
  ]);
  const seasons = [...(data ?? [])].sort(compareSeasons).reverse();
  // Admins (and site admins) get a way back into managing the league
  const isAdmin = (await supabase.rpc("is_league_admin", { p_league: league.id })).data === true;
  const active = seasons.filter((s) => !s.archived_at && !s.is_historical);
  // Latest rosters: the newest locked season this viewer can see; the embed only uses public ones
  const latestLocked = seasons.find((s) => s.status === "locked");
  const embedLatest = !league.is_private && !!(await latestLockedSeason(league.slug));
  // Most recent first
  const past = seasons
    .filter((s) => s.archived_at || s.is_historical)
    .sort((a, b) => (b.starts_on ?? "").localeCompare(a.starts_on ?? "") || b.name.localeCompare(a.name));
  const seasonLink = (s: Season, showStatus: boolean) => (
    <li key={s.id}>
      <Link
        href={`/${league.slug}/${s.slug}`}
        className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 p-4 hover:border-emerald-500 dark:border-neutral-800"
      >
        <span className="min-w-0">
          <span className="font-semibold">{s.name}</span>
          <span className="block text-sm text-neutral-500">{seasonDates(s)}</span>
        </span>
        {showStatus && <StatusBadge season={s} />}
      </Link>
    </li>
  );

  return (
    <>
      <header>
        {isAdmin && (
          <Link
            href={`/${league.slug}/admin`}
            className="float-right rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            Manage league
          </Link>
        )}
        <h1 className="text-3xl font-extrabold tracking-tight">{league.name}</h1>
        <Link
          href={`/${league.slug}/analytics`}
          className="mr-4 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
        >
          <Icon name="analytics" /> Analytics
        </Link>
        {latestLocked && (
          <span className="mr-4 text-sm font-medium">
            <PrintRosters
              href={`/${league.slug}/${latestLocked.slug}/rosters`}
              label="Print latest rosters"
              embeddable={embedLatest}
              embedHref={`/${league.slug}/rosters/latest`}
              boardHref={`/${league.slug}/latest`}
              className="text-emerald-700 hover:underline dark:text-emerald-400"
              title="The newest locked season: captain on top, players by position"
            />
          </span>
        )}
        {league.homepage_url && (
          <a
            href={league.homepage_url}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-emerald-700 hover:underline dark:text-emerald-400"
          >
            League homepage ↗
          </a>
        )}
      </header>
      {seasons.length === 0 && <p className="text-sm text-neutral-500">No seasons yet.</p>}
      {active.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">
            Active seasons <span className="font-normal text-neutral-500">({active.length})</span>
          </h2>
          <ul className="space-y-2">{active.map((s) => seasonLink(s, true))}</ul>
        </section>
      )}
      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">
            Past seasons <span className="font-normal text-neutral-500">({past.length})</span>
          </h2>
          <PagedList items={past.map((s) => seasonLink(s, false))} />
        </section>
      )}
      <SponsorStrip sponsors={sponsors.map(toSponsor)} />
    </>
  );
}
