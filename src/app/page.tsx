import Link from "next/link";
import { Suspense } from "react";
import { Beta } from "@/components/beta";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-4xl font-extrabold tracking-tight">
          RecDraft
          <Beta />
        </h1>
        <p className="text-neutral-500">Live draft boards for rec leagues.</p>
      </header>

      <section className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Go to your league</h2>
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

      <section className="space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Captains</h2>
        <p className="text-sm text-neutral-500">
          Open the login link your league sent you by text or email. No link? Go to your league&apos;s draft board and tap{" "}
          <span className="font-medium">Join the draft</span>.
        </p>
      </section>

      <section className="space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Run a league</h2>
        <p className="text-sm text-neutral-500">Set up your league, players and seasons, then run the draft live.</p>
        <p className="flex gap-4 text-sm">
          <Link href="/admin/login" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Log in
          </Link>
          <Link href="/admin/signup" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Create an account
          </Link>
        </p>
      </section>
    </main>
  );
}

async function NotFound({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { notfound } = await searchParams;
  return notfound ? (
    <p className="text-sm text-red-600 dark:text-red-400">That isn&apos;t a league address. Check the spelling and try again.</p>
  ) : null;
}
