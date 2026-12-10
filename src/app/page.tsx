import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-4xl font-extrabold tracking-tight">RecDraft</h1>
        <p className="text-neutral-500">Live draft boards for rec leagues.</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">View a draft board</h2>
        <Suspense fallback={<p className="text-sm text-neutral-500">Loading boards…</p>}>
          <Boards />
        </Suspense>
      </section>

      <section className="space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Join the draft</h2>
        <p className="text-sm text-neutral-500">
          Captains: open the link your league admin emailed you to set your priority list and make your picks. No
          password needed.
        </p>
      </section>

      <footer className="text-sm">
        <Link href="/admin" className="text-neutral-500 underline">
          League admin
        </Link>
      </footer>
    </main>
  );
}

async function Boards() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("seasons")
    .select("slug, name, status, leagues(slug, name)")
    .eq("is_historical", false)
    .order("created_at", { ascending: false })
    .limit(20)
    .returns<{ slug: string; name: string; status: string; leagues: { slug: string; name: string } }[]>();

  if (!data?.length) {
    return <p className="text-sm text-neutral-500">No drafts yet. Boards show up here once a league sets up a season.</p>;
  }
  return (
    <ul className="space-y-2">
      {data.map((s) => (
        <li key={`${s.leagues.slug}/${s.slug}`}>
          <Link
            href={`/${s.leagues.slug}/${s.slug}`}
            className="flex items-center justify-between rounded-xl border border-neutral-200 p-4 hover:border-emerald-500 dark:border-neutral-800"
          >
            <span>
              <span className="font-semibold">{s.leagues.name}</span>
              <span className="block text-sm text-neutral-500">{s.name}</span>
            </span>
            {s.status === "drafting" && (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">LIVE</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
