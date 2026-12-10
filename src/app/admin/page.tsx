import Link from "next/link";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { League } from "@/lib/types";
import { signOut } from "./actions";
import { CreateLeague } from "./create-league";

export default function AdminHome() {
  return (
    <Page title="Your leagues">
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <Leagues />
      </Suspense>
    </Page>
  );
}

async function Leagues() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("league_admins")
    .select("leagues(*)")
    .eq("user_id", user.id)
    .returns<{ leagues: League }[]>();
  const leagues = (data ?? []).map((row) => row.leagues).filter(Boolean);

  return (
    <>
      {leagues.length > 0 && (
        <ul className="space-y-2">
          {leagues.map((league) => (
            <li key={league.id}>
              <Link
                href={`/admin/${league.slug}`}
                className="block rounded-xl border border-neutral-200 p-4 hover:border-emerald-500 dark:border-neutral-800"
              >
                <span className="font-semibold">{league.name}</span>
                <span className="block text-sm text-neutral-500">recdraft/{league.slug}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {leagues.length === 0 && <p className="text-neutral-500">You don&apos;t have any leagues yet.</p>}
      <CreateLeague />

      <form action={signOut} className="flex items-center justify-between text-sm text-neutral-500">
        <span>Signed in as {user.email}</span>
        <button type="submit" className="underline">
          Sign out
        </button>
      </form>
    </>
  );
}
