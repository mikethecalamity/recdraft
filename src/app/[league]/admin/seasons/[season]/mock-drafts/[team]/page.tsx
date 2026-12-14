import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { loadBoard } from "@/lib/board-data";
import { createAdminClient } from "@/lib/supabase/server";
import { MockDraftView } from "../../../../../[season]/draft-board";

export const metadata = { title: "Captain's mock draft" };

/** One captain's private mock draft, read-only, for the league's admins. */
export default function CaptainMockPage({ params }: PageProps<"/[league]/admin/seasons/[season]/mock-drafts/[team]">) {
  return (
    <Suspense fallback={<Page title="Mock draft">Loading…</Page>}>
      <CaptainMock params={params} />
    </Suspense>
  );
}

async function CaptainMock({ params }: Pick<PageProps<"/[league]/admin/seasons/[season]/mock-drafts/[team]">, "params">) {
  const { league: slug, season, team } = await params;
  await requireLeagueAdmin(slug);
  const data = await loadBoard(slug, season, { captainMockOf: team });
  // A captain's team, or someone else's own mock (invited, or an admin's)
  const { data: personal } = data.teams.some((t) => t.id === team)
    ? { data: null }
    : await createAdminClient().from("personal_mocks").select("name, kind").eq("id", team).maybeSingle<{ name: string; kind: string }>();
  const teamName =
    data.teams.find((t) => t.id === team)?.name ?? (personal ? `${personal.name}${personal.kind === "admin" ? " Ⓐ" : ""}` : "This team");
  return (
    <Page wide title={`${teamName}'s mock draft`} back={{ href: `/${slug}/admin/seasons/${season}/mock-drafts`, label: "Mock drafts" }}>
      <p className="-mt-2 text-sm text-neutral-500">
        {data.season.name} · {personal ? "their" : "the captain’s"} own practice draft, updated{" "}
        {data.mock ? new Date(data.mock.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}. Tap a player to
        see their card.
      </p>
      <MockDraftView data={data} />
    </Page>
  );
}
