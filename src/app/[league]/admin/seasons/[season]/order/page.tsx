import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { loadSeason, loadSeasonData, seasonProblems } from "@/lib/seasons";
import { OrderPicker } from "./order-picker";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]/order">): Promise<Metadata> {
  return leagueTitle(params, "Draft order");
}

export default function OrderPage({ params }: PageProps<"/[league]/admin/seasons/[season]/order">) {
  return (
    <Suspense fallback={<Page title="Set draft order">Loading…</Page>}>
      <Order params={params} />
    </Suspense>
  );
}

async function Order({ params }: { params: PageProps<"/[league]/admin/seasons/[season]/order">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const data = await loadSeasonData(supabase, season);
  const back = `/${league.slug}/admin/seasons/${season.slug}`;

  const restarting = season.status === "drafting";
  if ((season.status !== "setup" && !restarting) || data.picks.some((p) => !p.is_locked)) redirect(back);
  const problems = restarting ? [] : seasonProblems(data);

  return (
    <Page title="Set draft order" back={{ href: back, label: season.name }}>
      {problems.length ? (
        <Card>
          <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Fix these on the season page first:</p>
          <ul className="list-disc pl-5 text-sm">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <OrderPicker
            leagueSlug={league.slug}
            seasonSlug={season.slug}
            seasonName={season.name}
            teams={data.teams.map((t) => ({ id: t.id, name: t.name, min: t.pick_min, max: t.pick_max }))}
            initialOrder={restarting ? data.teams.filter((t) => t.draft_slot).map((t) => t.id) : []}
            restarting={restarting}
          />
        </Card>
      )}
    </Page>
  );
}
