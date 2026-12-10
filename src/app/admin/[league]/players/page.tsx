import { createHash } from "node:crypto";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import type { CustomField, PlayerWithContact } from "@/lib/types";
import { ImportPlayers } from "./import-players";
import { PlayersTable } from "./players-table";

export default function PlayersPage({ params }: PageProps<"/admin/[league]/players">) {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <Suspense fallback={<p className="text-neutral-500">Loading players…</p>}>
        <Players params={params} />
      </Suspense>
    </main>
  );
}

async function Players({ params }: { params: PageProps<"/admin/[league]/players">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const [{ data: fields }, { data: players }] = await Promise.all([
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
    supabase
      .from("players")
      .select("*, player_contacts(*)")
      .eq("league_id", league.id)
      .order("last_name")
      .order("first_name")
      .returns<PlayerWithContact[]>(),
  ]);

  // Remount the table when the data changes underneath it (e.g. after an import)
  const version = createHash("md5").update(JSON.stringify([players, fields])).digest("hex");

  return (
    <>
      <div className="space-y-1">
        <a href={`/admin/${league.slug}`} className="text-sm text-neutral-500 hover:underline">
          ← {league.name}
        </a>
        <h1 className="text-2xl font-bold">Players</h1>
      </div>
      <Card>
        <ImportPlayers slug={league.slug} />
      </Card>
      <Card>
        <PlayersTable key={version} slug={league.slug} fields={fields ?? []} initial={players ?? []} />
      </Card>
    </>
  );
}
