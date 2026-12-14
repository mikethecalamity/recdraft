import type { Metadata } from "next";
import { seasonLinkTitle } from "@/lib/titles";
import { Suspense } from "react";
import { ReadOnlyMock } from "@/components/read-only-mock";
import { Page } from "@/components/ui";
import type { MockPick } from "@/lib/mock";
import { loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/v/[token]">): Promise<Metadata> {
  const { token } = await params;
  const personal = await seasonLinkTitle({ table: "personal_mocks", column: "view_token" }, token, "Mock draft");
  return personal.openGraph || personal.title !== "Mock draft"
    ? personal
    : seasonLinkTitle({ table: "mock_drafts", column: "view_token" }, token, "Mock draft");
}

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
  const valid = /^[A-Za-z0-9_-]{16,64}$/.test(token);
  const { data: personal } = valid
    ? await db
        .from("personal_mocks")
        .select("season_id, kind, name, team_order, picks")
        .eq("view_token", token)
        .maybeSingle<{ season_id: string; kind: string; name: string; team_order: string[]; picks: MockPick[] }>()
    : { data: null };
  // Or a captain's own mock (named for the captain, ★)
  const { data: captains } =
    valid && !personal
      ? await db
          .from("mock_drafts")
          .select("season_id, team_order, picks, teams(players!teams_captain_player_id_fkey(first_name, last_name))")
          .eq("view_token", token)
          .maybeSingle<{
            season_id: string;
            team_order: string[];
            picks: MockPick[];
            teams: { players: { first_name: string; last_name: string } | null } | null;
          }>()
      : { data: null };
  const captain = captains?.teams?.players;
  const mock =
    personal ??
    (captains ? { ...captains, kind: "captain", name: captain ? `${captain.first_name} ${captain.last_name}`.trim() : "A captain" } : null);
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
    <Page wide title={`${mock.name}${mock.kind === "captain" ? " ★" : mock.kind === "admin" ? " Ⓐ" : ""}: mock draft`}>
      <p className="-mt-2 text-sm text-neutral-500">
        {league.name} · {season.name}
      </p>
      <ReadOnlyMock league={league} data={data} saved={mock.picks.length ? { team_order: mock.team_order, picks: mock.picks } : null} />
    </Page>
  );
}
