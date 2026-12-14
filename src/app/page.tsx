import { Wordmark } from "@/components/wordmark";
import { pageMeta, SITE, SITE_DESCRIPTION } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { Beta } from "@/components/beta";
import { getUser } from "@/lib/auth";
import { canCreateLeague } from "@/lib/league-creators";
import { createAdminClient } from "@/lib/supabase/server";
import { seasonSummary, type SeasonSummary } from "@/lib/league-summary";
import { photoUrl } from "@/lib/photos";
import type { League } from "@/lib/types";

export const metadata = {
  title: { absolute: "RecDraft: Live draft boards for rec leagues" },
  ...pageMeta("/", SITE_DESCRIPTION),
};

// For search engines: what RecDraft is (not shown on the page)
const APP_DATA = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "RecDraft",
  url: SITE,
  description: SITE_DESCRIPTION,
  applicationCategory: "SportsApplication",
  operatingSystem: "Any (web browser)",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(APP_DATA) }} />
      <header className="space-y-2">
        <h1 className="text-4xl font-extrabold tracking-tight">
          <Wordmark />
          <Beta />
        </h1>
        <p className="text-neutral-500">Live draft boards for recreational leagues.</p>
      </header>

      {/* Signed-in admins see their leagues first; holds the space while we check, so nothing flashes */}
      <Suspense fallback={<div aria-hidden className="min-h-72" />}>
        <HomeBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NotFound({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { notfound, link, deleted } = await searchParams;
  if (deleted === "1") return <p className="text-sm text-neutral-500">Your account was deleted.</p>;
  if (link === "invalid") {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">
        That captain link doesn&apos;t work anymore. Ask your league admin to send you a new one.
      </p>
    );
  }
  return notfound ? (
    <p className="text-sm text-red-600 dark:text-red-400">That isn&apos;t a league address. Check the spelling and try again.</p>
  ) : null;
}

/** Admins: their leagues, then Find another league. Everyone else: Find your league, then Run a league. */
async function HomeBody({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const user = await getUser();
  if (!user) {
    return (
      <>
        <FindLeague title="Find your league" searchParams={searchParams} />
        <RunLeague signedIn={false} />
      </>
    );
  }
  const [creator, { data }] = await Promise.all([
    canCreateLeague(user),
    createAdminClient()
      .from("league_admins")
      .select("leagues(id, slug, name, logo_path, seasons(status, archived_at, is_historical))")
      .eq("user_id", user.id)
      .returns<{ leagues: (Pick<League, "id" | "slug" | "name" | "logo_path"> & { seasons: SeasonSummary[] }) | null }[]>(),
  ]);
  const leagues = (data ?? [])
    .map((r) => r.leagues)
    .filter((l) => !!l)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  if (!leagues.length && !creator) {
    return (
      <>
        <FindLeague title="Find your league" searchParams={searchParams} />
        <RunLeague signedIn />
      </>
    );
  }
  return (
    <>
      <YourLeagues leagues={leagues} />
      <FindLeague title="Find another league" searchParams={searchParams} />
    </>
  );
}

/** One tap into each league they run */
function YourLeagues({ leagues }: { leagues: (Pick<League, "id" | "slug" | "name" | "logo_path"> & { seasons: SeasonSummary[] })[] }) {
  return (
    <section className="space-y-1 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Your leagues</h2>
        <Link href="/admin" className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
          All →
        </Link>
      </div>
      {leagues.length ? (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {leagues.map((l) => (
            <li key={l.id}>
              <Link
                href={`/${l.slug}/admin`}
                className="flex items-center gap-3 py-3 last:pb-0 hover:text-emerald-700 dark:hover:text-emerald-400"
              >
                {l.logo_path ? (
                  // eslint-disable-next-line @next/next/no-img-element -- storage URL
                  <img src={photoUrl(l.logo_path)!} alt="" className="h-10 w-10 shrink-0 object-contain" />
                ) : (
                  <span
                    aria-hidden
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  >
                    {l.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{l.name}</span>
                  <span className="block text-sm text-neutral-500">{seasonSummary(l.seasons)}</span>
                </span>
                <span aria-hidden className="text-neutral-400">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pt-1 text-sm text-neutral-500">
          You don&apos;t have a league yet.{" "}
          <Link href="/admin" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Create one
          </Link>
        </p>
      )}
    </section>
  );
}

function FindLeague({ title, searchParams }: { title: string; searchParams: PageProps<"/">["searchParams"] }) {
  return (
    <section className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <h2 className="text-lg font-semibold">{title}</h2>
      {/* Leagues aren't listed here: you go to your own league's page */}
      <form action="/go" className="flex flex-wrap gap-2">
        <label className="flex min-w-0 flex-1 items-center rounded-lg border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-900">
          <span className="text-neutral-400">recdraft/</span>
          <input
            name="league"
            required
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="your-league"
            aria-label="Your league's address"
            className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none"
          />
        </label>
        <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          Go
        </button>
      </form>
      <Suspense fallback={null}>
        <NotFound searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-neutral-500">
        Your league admin can tell you the address. It&apos;s usually short, like the league&apos;s initials.
      </p>
    </section>
  );
}

function RunLeague({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <h2 className="text-lg font-semibold">Run a league</h2>
      <p className="text-sm text-neutral-500">
        Set up your league, players and seasons, then run the draft live. RecDraft is invite-only during the beta: request access and
        we&apos;ll email you a link to get started.
      </p>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link href="/request-access" className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700">
          Request access
        </Link>
        {!signedIn && (
          <span className="text-neutral-500">
            Already have an account?{" "}
            <Link href="/admin/login" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              Log in
            </Link>
          </span>
        )}
      </div>
    </section>
  );
}
