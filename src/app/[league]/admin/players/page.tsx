import type { Metadata } from "next";
import { allRows } from "@/lib/all-rows";
import { nameColumns, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { createHash } from "node:crypto";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import type { CustomField, PlayerWithContact } from "@/lib/types";
import { possibleDuplicates } from "@/lib/duplicates";
import Link from "next/link";
import { MergeAndFix, type MergePair } from "./merge-and-fix";
import { PlayersTable } from "./players-table";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/players">): Promise<Metadata> {
  return leagueTitle(params, "Players");
}

export default function PlayersPage({ params, searchParams }: PageProps<"/[league]/admin/players">) {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <Suspense fallback={<p className="text-neutral-500">Loading players…</p>}>
        <Players params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Players({
  params,
  searchParams,
}: {
  params: PageProps<"/[league]/admin/players">["params"];
  searchParams: PageProps<"/[league]/admin/players">["searchParams"];
}) {
  const { league: slug } = await params;
  // Just imported (from the Import players page)
  const { added, updated } = await searchParams;
  const count = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
  const imported = count(added) !== null || count(updated) !== null ? { added: count(added) ?? 0, updated: count(updated) ?? 0 } : null;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const [{ data: fields }, { data: players }, { data: memberships }] = await Promise.all([
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
    allRows((from, to) =>
      supabase
        .from("players")
        .select("*, player_contacts(*)")
        .eq("league_id", league.id)
        .order(nameColumns(nameSortOf(league))[0])
        .order(nameColumns(nameSortOf(league))[1])
        .order("id")
        .range(from, to)
        .returns<PlayerWithContact[]>(),
    ),
    allRows((from, to) =>
      supabase
        .from("season_players")
        .select("player_id, seasons!inner(league_id)")
        .eq("seasons.league_id", league.id)
        .order("season_id")
        .order("player_id")
        .range(from, to)
        .returns<{ player_id: string }[]>(),
    ),
  ]);

  // Possible duplicates for Merge & fix, minus pairs marked "not the same"
  const seasonCount = new Map<string, number>();
  for (const m of memberships ?? []) seasonCount.set(m.player_id, (seasonCount.get(m.player_id) ?? 0) + 1);
  const side = (p: PlayerWithContact) => ({
    id: p.id,
    slug: p.slug,
    name: `${p.first_name} ${p.last_name}`.trim(),
    email: p.player_contacts?.email ?? "",
    seasons: seasonCount.get(p.id) ?? 0,
  });
  const pairs: MergePair[] = (
    await possibleDuplicates(
      supabase,
      league.id,
      // Same email or phone counts too, not just similar names
      (players ?? []).map((p) => ({ ...p, email: p.player_contacts?.email ?? null, phone: p.player_contacts?.phone ?? null })),
    )
  ).map(({ a, b, reason }) => ({
    a: side(a),
    b: side(b),
    reason,
  }));

  // Remount the table when the data changes underneath it (e.g. after an import)
  const version = createHash("md5")
    .update(JSON.stringify([players, fields]))
    .digest("hex");

  return (
    <>
      <div className="space-y-1">
        <a href={`/${league.slug}/admin`} className="text-sm text-neutral-500 hover:underline">
          ← {league.name}
        </a>
        <h1 className="text-2xl font-bold">Players</h1>
      </div>
      {imported && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          Imported: {imported.added} added, {imported.updated} updated.
        </p>
      )}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href={`/${league.slug}/admin/players/import`}
              className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700"
            >
              Import players
            </Link>
            <Link
              href={`/${league.slug}/admin/players/photos`}
              className="rounded-lg px-3 py-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
            >
              Import photos
            </Link>
            {/* Export always comes last */}
            <a
              href={`/${league.slug}/admin/players/csv?file=export`}
              className="rounded-lg px-3 py-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
            >
              Export players
            </a>
          </div>
          <MergeAndFix key={version} slug={league.slug} pairs={pairs} />
        </div>
      </Card>
      <Card>
        <PlayersTable key={version} slug={league.slug} fields={fields ?? []} initial={players ?? []} nameSort={nameSortOf(league)} />
      </Card>
    </>
  );
}
