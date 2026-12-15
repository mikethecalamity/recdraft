import { textingStatus } from "@/lib/sms";
import { contactRules } from "@/lib/contact-rules";
import { nameKey, nameSortOf } from "@/lib/name-sort";
import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { leagueMockEditor } from "@/lib/mock-editor-data";
import { captainContactProblems, loadSeason, loadSeasonData, playerName, seasonProblems } from "@/lib/seasons";
import { linkOrigin } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/server";
import { AdminMockEditor } from "./admin-mock-editor";
import { MockShare, WhoMakesIt } from "./mock-share";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]/mock">): Promise<Metadata> {
  return leagueTitle(params, "Mock draft");
}

export default function MockDraftPage({ params, searchParams }: PageProps<"/[league]/admin/seasons/[season]/mock">) {
  return (
    <Suspense fallback={<Page title="Mock draft">Loading…</Page>}>
      <Mock params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Mock({
  params,
  searchParams,
}: {
  params: PageProps<"/[league]/admin/seasons/[season]/mock">["params"];
  searchParams: PageProps<"/[league]/admin/seasons/[season]/mock">["searchParams"];
}) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { mode } = await searchParams;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const back = `/${league.slug}/admin/seasons/${season.slug}`;
  // Admins can change the mock until the season is locked
  if (season.status === "locked" || season.archived_at) redirect(back);
  const data = await loadSeasonData(supabase, season);
  if (season.status === "setup") {
    const problems = [
      ...seasonProblems(data),
      ...(await captainContactProblems(
        supabase,
        data.teams.map((t) => t.captain_player_id),
        data.players,
        contactRules(league),
      )),
    ];
    if (problems.length) {
      return (
        <Page title="Mock draft" back={{ href: back, label: season.name }}>
          <p className="text-sm text-amber-700 dark:text-amber-400">Fix the season setup first: {problems[0]}</p>
        </Page>
      );
    }
  }

  const db = createAdminClient();
  // The official mock is someone's own mock (promoted): edit that one
  if (season.official_mock_id) {
    const { data: promoted } = await db
      .from("personal_mocks")
      .select("token")
      .eq("id", season.official_mock_id)
      .maybeSingle<{ token: string }>();
    if (promoted) redirect(`/p/${promoted.token}`);
  }
  const editor = await leagueMockEditor(db, data, nameSortOf(league));
  const { data: share } = await db
    .from("mock_draft_links")
    .select("token, email, phone, name")
    .eq("season_id", season.id)
    .maybeSingle<{ token: string; email: string | null; phone: string | null; name: string | null }>();
  const shareLink = share ? `${await linkOrigin()}/m/${share.token}` : null;
  const pre = season.status === "setup";

  // First time: who's making it?
  if (pre && !editor.initial && !share && mode !== "self") {
    const [{ data: contacts }, texting] = await Promise.all([
      db
        .from("player_contacts")
        .select("player_id, email, phone")
        .in("player_id", [...data.players.keys()])
        .returns<{ player_id: string; email: string | null; phone: string | null }[]>(),
      textingStatus(),
    ]);
    const contactOf = new Map((contacts ?? []).map((c) => [c.player_id, c]));
    // Anyone with an email, or a phone once texting is on
    const people = [...data.players.values()]
      .map((p) => ({
        id: p.id,
        name: playerName(p),
        sortKey: nameKey(p.first_name, p.last_name, nameSortOf(league)),
        email: !!contactOf.get(p.id)?.email?.trim(),
        phone: !!contactOf.get(p.id)?.phone?.trim(),
      }))
      .filter((p) => p.email || (texting.ready && p.phone))
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    return (
      <Page wide title="Add mock draft" back={{ href: back, label: season.name }}>
        <WhoMakesIt leagueSlug={league.slug} seasonSlug={season.slug} people={people} texting={texting} selfHref="?mode=self" />
      </Page>
    );
  }

  return (
    <Page wide title={editor.initial ? "Edit mock draft" : "Add mock draft"} back={{ href: back, label: season.name }}>
      {share && shareLink && (
        <MockShare
          leagueSlug={league.slug}
          seasonSlug={season.slug}
          link={shareLink}
          who={share.name ?? share.email ?? share.phone ?? "someone"}
          open={pre}
        />
      )}
      {!pre && (
        <p className="-mt-2 text-sm text-neutral-500">
          The real draft has started, so only admins can change the mock now (until the season is locked).{" "}
          <Link href={`/${league.slug}/${season.slug}?tab=mock`} className="text-emerald-700 hover:underline dark:text-emerald-400">
            See it on the board
          </Link>
        </p>
      )}
      <AdminMockEditor leagueSlug={league.slug} seasonSlug={season.slug} {...editor} />
    </Page>
  );
}
