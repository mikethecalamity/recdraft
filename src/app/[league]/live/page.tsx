import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { seasonDates } from "@/lib/seasons";
import { createClient } from "@/lib/supabase/server";
import { leagueTitle } from "@/lib/titles";
import type { League, Season } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/[league]/live">): Promise<Metadata> {
  return leagueTitle(params, "Live draft");
}

/**
 * /<league>/live: a link that always works. One draft running → its board. None → the
 * league home. More than one → a short list to pick from. Only seasons the visitor can
 * see count (private seasons only for admins).
 */
export default function LivePage({ params }: PageProps<"/[league]/live">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-10">
      <Suspense fallback={<p className="text-neutral-500">Finding the live draft…</p>}>
        <Live params={params} />
      </Suspense>
    </main>
  );
}

async function Live({ params }: { params: PageProps<"/[league]/live">["params"] }) {
  const { league: slug } = await params;
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("*").eq("slug", slug).maybeSingle<League>();
  if (!league) notFound();
  const { data } = await supabase
    .from("seasons")
    .select("*")
    .eq("league_id", league.id)
    .eq("status", "drafting")
    .is("archived_at", null)
    .order("name")
    .returns<Season[]>();
  const live = data ?? [];
  if (live.length === 0) redirect(`/${league.slug}`);
  if (live.length === 1) redirect(`/${league.slug}/${live[0].slug}`);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{league.name}</h1>
        <p className="text-neutral-500">{live.length} drafts are live right now. Pick one:</p>
      </div>
      <ul className="space-y-2">
        {live.map((s) => (
          <li key={s.id}>
            <Link
              href={`/${league.slug}/${s.slug}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 p-4 hover:border-emerald-500 dark:border-neutral-800"
            >
              <span>
                <span className="block font-semibold">{s.name}</span>
                {seasonDates(s) && <span className="text-sm text-neutral-500">{seasonDates(s)}</span>}
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                Drafting now
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
