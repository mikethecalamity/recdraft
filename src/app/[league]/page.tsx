import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { compareSeasons, seasonDates } from "@/lib/seasons";
import { createClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";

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
  const { data } = await supabase.from("seasons").select("*").eq("league_id", league.id).returns<Season[]>();
  const seasons = [...(data ?? [])].sort(compareSeasons).reverse();
  // Admins (and site admins) get a way back into managing the league
  const isAdmin = (await supabase.rpc("is_league_admin", { p_league: league.id })).data === true;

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
        {league.homepage_url && (
          <a href={league.homepage_url} target="_blank" rel="noreferrer" className="text-sm text-emerald-700 hover:underline dark:text-emerald-400">
            League homepage ↗
          </a>
        )}
      </header>
      <ul className="space-y-2">
        {seasons.map((s) => (
          <li key={s.id}>
            <Link
              href={`/${league.slug}/${s.slug}`}
              className="flex items-center justify-between rounded-xl border border-neutral-200 p-4 hover:border-emerald-500 dark:border-neutral-800"
            >
              <span>
                <span className="font-semibold">{s.name}</span>
                <span className="block text-sm text-neutral-500">{seasonDates(s)}</span>
              </span>
              {s.status === "drafting" && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">LIVE</span>}
            </Link>
          </li>
        ))}
        {seasons.length === 0 && <p className="text-sm text-neutral-500">No seasons yet.</p>}
      </ul>
    </>
  );
}
