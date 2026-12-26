import type { Metadata } from "next";
import { allRows } from "@/lib/all-rows";
import { nameColumns, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { BulkPhotos } from "./bulk-photos";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/players/photos">): Promise<Metadata> {
  return leagueTitle(params, "Import photos");
}

export default function PhotosPage({ params }: PageProps<"/[league]/admin/players/photos">) {
  return (
    <Suspense fallback={<Page title="Import photos">Loading…</Page>}>
      <Photos params={params} />
    </Suspense>
  );
}

async function Photos({ params }: { params: PageProps<"/[league]/admin/players/photos">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: players } = await allRows((from, to) =>
    supabase
      .from("players")
      .select("id, slug, first_name, last_name, photo_path")
      .eq("league_id", league.id)
      .order(nameColumns(nameSortOf(league))[0])
      .order(nameColumns(nameSortOf(league))[1])
      .order("id")
      .range(from, to)
      .returns<{ id: string; slug: string; first_name: string; last_name: string; photo_path: string | null }[]>(),
  );

  return (
    <Page title="Import photos" back={{ href: `/${league.slug}/admin/players`, label: "Players" }}>
      <p className="-mt-2 text-sm text-neutral-500">
        Choose several photos or a .zip of them. Named like &ldquo;Brianna Rivers.jpg&rdquo;, they&apos;re matched to players automatically;
        pick the rest from the list. Photos are cropped square and shrunk before uploading.
      </p>
      <BulkPhotos slug={league.slug} players={players ?? []} />
    </Page>
  );
}
