import type { Metadata } from "next";
import { ResetOnLeave } from "@/components/reset-on-leave";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { siteOrigin } from "@/lib/site-url";
import { ImportSeason } from "./import-season";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/import">): Promise<Metadata> {
  return leagueTitle(params, "Import a past season");
}

export default function ImportSeasonPage({ params }: PageProps<"/[league]/admin/seasons/import">) {
  return (
    <Suspense fallback={<Page title="Import a past season">Loading…</Page>}>
      <Import params={params} />
    </Suspense>
  );
}

async function Import({ params }: { params: PageProps<"/[league]/admin/seasons/import">["params"] }) {
  const { league: slug } = await params;
  const { league } = await requireLeagueAdmin(slug);
  const currentYear = new Date().getFullYear(); // after the request-time data above
  return (
    <Page title="Import a past season" back={{ href: `/${league.slug}/admin`, label: league.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        Bring in a draft from before RecDraft so players&apos; history goes back further. The season is saved as finished.
      </p>
      <ResetOnLeave>
        <ImportSeason leagueSlug={league.slug} baseUrl={`${await siteOrigin()}/${league.slug}`} currentYear={currentYear} />
      </ResetOnLeave>
    </Page>
  );
}
