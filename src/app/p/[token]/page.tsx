import type { Metadata } from "next";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { logActivity } from "@/lib/activity";
import { mockEditorData } from "@/lib/mock-editor-data";
import { loadSeasonData } from "@/lib/seasons";
import { ReadOnlyMock } from "@/components/read-only-mock";
import type { League } from "@/lib/types";
import { personalMockByToken } from "./actions";
import { PersonalMock } from "./personal-mock";

export const metadata: Metadata = { title: "My mock draft", robots: { index: false, follow: false } };

/** Someone's own private mock draft (invited by an admin, or an admin's own), from their personal link. */
export default function PersonalMockPage({ params, searchParams }: PageProps<"/p/[token]">) {
  return (
    <Suspense fallback={<Page title="My mock draft">Loading…</Page>}>
      <Personal params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Personal({
  params,
  searchParams,
}: {
  params: PageProps<"/p/[token]">["params"];
  searchParams: PageProps<"/p/[token]">["searchParams"];
}) {
  const { token } = await params;
  // The board they came from (the board's Edit mock draft adds it), to start a new one there
  const from = (await searchParams).board;
  const board = typeof from === "string" && /^\/[a-z0-9-]+\/[a-z0-9-]+$/.test(from) ? from : null;
  const found = await personalMockByToken(token);
  const { data: league } = found
    ? await found.db.from("leagues").select("*").eq("id", found.season.league_id).maybeSingle<League>()
    : { data: null };
  if (!found || !league) {
    return (
      <Page title="My mock draft">
        <p className="text-neutral-500">This mock draft link doesn&apos;t exist any more.</p>
        {board ? (
          <a
            href={`${board}?mock=new`}
            className="inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Start a new mock draft
          </a>
        ) : (
          <p className="text-sm text-neutral-500">
            Start a new one from your league&apos;s draft board, or ask your league admin for a new link.
          </p>
        )}
      </Page>
    );
  }
  const { db, mock, season } = found;
  // Editable until the draft is locked; after that it shows their mock read-only
  const open = season.status !== "locked" && !season.archived_at;
  await logActivity({
    leagueId: league.id,
    seasonId: season.id,
    kind: "own_mock_opened",
    actorType: mock.kind === "admin" ? "admin" : "guest",
    actorLabel: mock.kind === "admin" ? mock.name : `${mock.name} (own mock draft)`,
    userId: mock.user_id,
    dedupeMinutes: 30,
  });
  const data = await loadSeasonData(db, season);
  const saved = mock.picks.length || mock.team_order.length ? { team_order: mock.team_order, picks: mock.picks } : null;
  return (
    <Page
      wide
      title={`${season.name} mock draft`}
      // Admins: back to Mock drafts; invited people: the board
      back={
        mock.kind === "admin"
          ? { href: `/${league.slug}/admin/seasons/${season.slug}/mock-drafts`, label: "Mock drafts" }
          : { href: `/${league.slug}/${season.slug}`, label: "Draft board" }
      }
    >
      <p className="-mt-2 text-sm text-neutral-500">
        {league.name} · {mock.name}
        {mock.kind === "admin" ? " Ⓐ" : ""}
      </p>
      {open && mock.kind === "guest" && !mock.email && !mock.phone && (
        // Started from the board: no email to send the link back to
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Bookmark this page: it&apos;s your link back to your mock draft. It saves as you go.
        </p>
      )}
      {open ? (
        data.teams.length ? (
          <PersonalMock
            token={token}
            seasonId={season.id}
            admin={mock.kind === "admin"}
            mock={await mockEditorData(league, data, mock.id, saved)}
          />
        ) : (
          <p className="text-neutral-500">The captains aren&apos;t set yet. Check back once they are.</p>
        )
      ) : (
        <>
          <p className="text-sm text-neutral-500">The draft is locked, so this mock draft can&apos;t be changed any more.</p>
          <ReadOnlyMock league={league} data={data} saved={saved} />
        </>
      )}
    </Page>
  );
}
