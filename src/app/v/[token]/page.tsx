import type { Metadata } from "next";
import { Suspense } from "react";
import { ReadOnlyMock } from "@/components/read-only-mock";
import { Page } from "@/components/ui";
import type { MockPick } from "@/lib/mock";
import { loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";

export const metadata: Metadata = { title: "Mock draft", robots: { index: false, follow: false } };

/** A shared, read-only view of someone's own mock draft (its own link, never the editable one). */
export default function SharedMockPage({ params }: PageProps<"/v/[token]">) {
  return (
    <Suspense fallback={<Page title="Mock draft">Loading…</Page>}>
      <Shared params={params} />
    </Suspense>
  );
}

async function Shared({ params }: { params: PageProps<"/v/[token]">["params"] }) {
  const { token } = await params;
  const db = createAdminClient();
  const { data: mock } = /^[A-Za-z0-9_-]{16,64}$/.test(token)
    ? await db
        .from("personal_mocks")
        .select("season_id, kind, name, team_order, picks")
        .eq("view_token", token)
        .maybeSingle<{ season_id: string; kind: string; name: string; team_order: string[]; picks: MockPick[] }>()
    : { data: null };
  const { data: season } = mock ? await db.from("seasons").select("*").eq("id", mock.season_id).maybeSingle<Season>() : { data: null };
  const { data: league } = season ? await db.from("leagues").select("*").eq("id", season.league_id).maybeSingle<League>() : { data: null };
  if (!mock || !season || !league) {
    return (
      <Page title="Mock draft">
        <p className="text-neutral-500">This link doesn&apos;t work any more.</p>
      </Page>
    );
  }
  const data = await loadSeasonData(db, season);
  return (
    <Page title={`${mock.name}${mock.kind === "admin" ? " Ⓐ" : ""}: mock draft`}>
      <p className="-mt-2 text-sm text-neutral-500">
        {league.name} · {season.name}
      </p>
      <ReadOnlyMock league={league} data={data} saved={mock.picks.length ? { team_order: mock.team_order, picks: mock.picks } : null} />
    </Page>
  );
}
