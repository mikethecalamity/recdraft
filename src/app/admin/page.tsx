import Link from "next/link";
import { Suspense } from "react";
import { TextingBanner } from "@/components/texting-banner";
import { Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { claimInvites } from "@/lib/invites";
import { photoUrl } from "@/lib/photos";
import { isSiteAdmin, openMessageCount } from "@/lib/site-admin";
import { createClient } from "@/lib/supabase/server";
import type { League } from "@/lib/types";
import { signOut } from "./actions";
import { CreateLeague } from "./create-league";
import { canCreateLeague } from "@/lib/league-creators";

export const metadata = { title: "Leagues" };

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
  await claimInvites(user); // invited while already logged in
  const siteAdmin = await isSiteAdmin(user);
  const openMessages = siteAdmin ? await openMessageCount() : 0;
  const supabase = await createClient();
  const { data } = await supabase
    .from("league_admins")
    .select("leagues(*, seasons(status, archived_at, is_historical))")
    .eq("user_id", user.id)
    .returns<{ leagues: League & { seasons: SeasonSummary[] } }[]>();
  // Alphabetical by league name
  const leagues = (data ?? [])
    .map((row) => row.leagues)
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return (
    <>
      {(leagues.length > 0 || siteAdmin) && <TextingBanner siteAdmin={siteAdmin} className="rounded-lg" />}
      {leagues.length > 0 && (
        <ul className="space-y-2">
          {leagues.map((league) => (
            <li key={league.id}>
              <Link
                href={`/${league.slug}/admin`}
                className="flex items-center gap-3 rounded-xl border border-neutral-200 p-4 hover:border-emerald-500 dark:border-neutral-800"
              >
                {league.logo_path && (
                  // eslint-disable-next-line @next/next/no-img-element -- storage URL
                  <img src={photoUrl(league.logo_path)!} alt="" className="h-11 w-11 shrink-0 object-contain" />
                )}
                <span className="min-w-0">
                  <span className="block font-semibold">{league.name}</span>
                  <span className="block text-sm text-neutral-500">{seasonSummary(league.seasons)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {leagues.length === 0 && <p className="text-neutral-500">You don&apos;t have any leagues yet.</p>}
      {(await canCreateLeague(user)) ? (
        <CreateLeague />
      ) : (
        <p className="text-sm text-neutral-500">
          Want to run your own league?{" "}
          <Link href="/request-access" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Request access
          </Link>
        </p>
      )}

      <form action={signOut} className="flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-500">
        <span>Signed in as {user.email}</span>
        <span className="flex items-center gap-4">
          {siteAdmin && (
            <Link href="/system" className="flex items-center gap-1.5 font-medium text-violet-700 hover:underline dark:text-violet-400">
              Site admin
              {openMessages > 0 && (
                <span
                  className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white"
                  title={`${openMessages} open message${openMessages === 1 ? "" : "s"}`}
                >
                  {openMessages}
                </span>
              )}
            </Link>
          )}
          <Link href="/account" className="hover:underline">
            Account
          </Link>
          <button type="submit" className="underline">
            Sign out
          </button>
        </span>
      </form>
    </>
  );
}

type SeasonSummary = { status: string; archived_at: string | null; is_historical: boolean };

/** "No active seasons", "1 active season", "2 active seasons · drafting now" */
function seasonSummary(seasons: SeasonSummary[]): string {
  const active = seasons.filter((s) => !s.archived_at && !s.is_historical);
  const parts = [active.length ? `${active.length} active season${active.length === 1 ? "" : "s"}` : "No active seasons"];
  if (active.some((s) => s.status === "drafting")) parts.push("drafting now");
  return parts.join(" · ");
}
