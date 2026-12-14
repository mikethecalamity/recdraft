import type { Metadata } from "next";
import { seasonLinkTitle } from "@/lib/titles";
import { redirect } from "next/navigation";
import { nameSortOf } from "@/lib/name-sort";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { leagueMockEditor } from "@/lib/mock-editor-data";
import { loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";
import { GuestMock } from "./guest-mock";
import { logActivity, mockLinkLabel } from "@/lib/activity";

export async function generateMetadata({ params }: PageProps<"/m/[token]">): Promise<Metadata> {
  return seasonLinkTitle({ table: "mock_draft_links", column: "token" }, (await params).token, "Mock draft");
}

export default function GuestMockPage({ params }: PageProps<"/m/[token]">) {
  return (
    <Suspense fallback={<Page title="Mock draft">Loading…</Page>}>
      <Guest params={params} />
    </Suspense>
  );
}

/**
 * A guest link for making a season's mock draft. Editable until the draft
 * starts; after that it opens the board's Mock draft tab to look at.
 */
async function Guest({ params }: { params: PageProps<"/m/[token]">["params"] }) {
  const { token } = await params;
  const db = createAdminClient();
  const { data: link } = /^[A-Za-z0-9_-]{16,64}$/.test(token)
    ? await db
        .from("mock_draft_links")
        .select("season_id, name, email, phone")
        .eq("token", token)
        .maybeSingle<{ season_id: string; name: string | null; email: string | null; phone: string | null }>()
    : { data: null };
  // Links from before official mocks became people's own mocks now open that person's mock
  if (!link && /^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    const { data: moved } = await db.from("personal_mocks").select("token").eq("token", token).maybeSingle<{ token: string }>();
    if (moved) redirect(`/p/${moved.token}`);
  }
  const { data: season } = link ? await db.from("seasons").select("*").eq("id", link.season_id).maybeSingle<Season>() : { data: null };
  const { data: league } = season ? await db.from("leagues").select("*").eq("id", season.league_id).maybeSingle<League>() : { data: null };
  if (!link || !season || !league) {
    return (
      <Page title="Mock draft">
        <p className="text-neutral-600 dark:text-neutral-300">
          This link doesn&apos;t work anymore. Ask the league&apos;s admins for a new one.
        </p>
      </Page>
    );
  }
  // Read-only once the draft starts: just show the mock on the board
  if (season.status !== "setup" || season.archived_at) redirect(`/${league.slug}/${season.slug}?tab=mock`);

  await logActivity({
    leagueId: league.id,
    seasonId: season.id,
    kind: "guest_mock_opened",
    actorType: "guest",
    actorLabel: mockLinkLabel(link),
    dedupeMinutes: 30,
  });
  const editor = await leagueMockEditor(db, await loadSeasonData(db, season), nameSortOf(league));
  return (
    <Page title={`${season.name} mock draft`} back={{ href: `/${league.slug}/${season.slug}/mock-draft`, label: "Draft board" }}>
      <p className="-mt-2 text-sm text-neutral-500">
        {league.name}. {link.name ? `Thanks, ${link.name.split(" ")[0]}! ` : ""}Put players where you think they&apos;ll go. It saves as you
        go, everyone sees it on the draft board, and you can keep changing it until the real draft starts.
      </p>
      <GuestMock token={token} {...editor} savedMessage="Saved: it's on the draft board for everyone to see." />
    </Page>
  );
}
