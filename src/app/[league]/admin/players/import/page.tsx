import type { Metadata } from "next";
import { ResetOnLeave } from "@/components/reset-on-leave";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { ImportPlayers } from "../import-players";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/players/import">): Promise<Metadata> {
  return leagueTitle(params, "Import players");
}

export default function ImportPlayersPage({ params }: PageProps<"/[league]/admin/players/import">) {
  return (
    <Suspense fallback={<Page title="Import players">Loading…</Page>}>
      <Import params={params} />
    </Suspense>
  );
}

async function Import({ params }: { params: PageProps<"/[league]/admin/players/import">["params"] }) {
  const { league: slug } = await params;
  const { league } = await requireLeagueAdmin(slug);
  return (
    <Page title="Import players" back={{ href: `/${league.slug}/admin/players`, label: "Players" }}>
      <p className="-mt-2 text-sm text-neutral-500">Add new players or update existing ones from a spreadsheet.</p>
      <ResetOnLeave>
        <ImportPlayers slug={league.slug} />
      </ResetOnLeave>
    </Page>
  );
}
