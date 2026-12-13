import { Wordmark } from "@/components/wordmark";
import Link from "next/link";
import { Suspense } from "react";
import { Beta } from "@/components/beta";
import { getUser } from "@/lib/auth";
import { canCreateLeague } from "@/lib/league-creators";
import { createAdminClient } from "@/lib/supabase/server";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-4xl font-extrabold tracking-tight">
          <Wordmark />
          <Beta />
        </h1>
        <p className="text-neutral-500">Live draft boards for recreational leagues.</p>
      </header>

      <section className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Find your league</h2>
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

      {/* Holds the space while we check who's signed in, so the logged-out card never flashes for admins */}
      <Suspense fallback={<div aria-hidden className="min-h-36" />}>
        <RunLeagueForViewer />
      </Suspense>
    </main>
  );
}

async function NotFound({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { notfound, link } = await searchParams;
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

/** League admins (and people approved to start one) go to their leagues; everyone else requests access. */
async function RunLeagueForViewer() {
  const user = await getUser();
  if (!user) return <RunLeague signedIn={false} />;
  const [creator, { count }] = await Promise.all([
    canCreateLeague(user),
    createAdminClient().from("league_admins").select("league_id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  return <RunLeague signedIn admin={creator || !!count} />;
}

function RunLeague({ signedIn, admin = false }: { signedIn: boolean; admin?: boolean }) {
  // Admins just get a button to their leagues
  if (admin) {
    return (
      <Link href="/admin" className="inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
        Go to your leagues
      </Link>
    );
  }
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
