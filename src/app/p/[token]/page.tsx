import type { Metadata } from "next";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { logActivity } from "@/lib/activity";
import { mockEditorData } from "@/lib/mock-editor-data";
import { loadSeasonData, playerName, type SeasonData } from "@/lib/seasons";
import { fitMock, mockBoard, type MockPick } from "@/lib/mock";
import type { League } from "@/lib/types";
import { personalMockByToken } from "./actions";
import { PersonalMock } from "./personal-mock";

export const metadata: Metadata = { title: "My mock draft", robots: { index: false, follow: false } };

/** Someone's own private mock draft (invited by an admin, or an admin's own), from their personal link. */
export default function PersonalMockPage({ params }: PageProps<"/p/[token]">) {
  return (
    <Suspense fallback={<Page title="My mock draft">Loading…</Page>}>
      <Personal params={params} />
    </Suspense>
  );
}

async function Personal({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  const { token } = await params;
  const found = await personalMockByToken(token);
  const { data: league } = found
    ? await found.db.from("leagues").select("*").eq("id", found.season.league_id).maybeSingle<League>()
    : { data: null };
  if (!found || !league) {
    return (
      <Page title="My mock draft">
        <p className="text-neutral-500">This link doesn&apos;t work any more. Ask your league admin for a new one.</p>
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
      {open ? (
        data.teams.length ? (
          <PersonalMock token={token} mock={await mockEditorData(league, data, mock.id, saved)} />
        ) : (
          <p className="text-neutral-500">The captains aren&apos;t set yet. Check back once they are.</p>
        )
      ) : (
        <ReadOnlyMock data={data} saved={saved} />
      )}
    </Page>
  );
}

/** Their mock after the draft is locked: the board, read-only */
function ReadOnlyMock({ data, saved }: { data: SeasonData; saved: { team_order: string[]; picks: MockPick[] } | null }) {
  if (!saved || !data.teams.length) {
    return <p className="text-neutral-500">The draft is locked, so mock drafts are closed.</p>;
  }
  const board = mockBoard(data.setup, fitMock(data.setup, { order: saved.team_order, picks: saved.picks }));
  const teamName = new Map(data.teams.map((t) => [t.id, t.name]));
  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-500">The draft is locked, so this mock draft can&apos;t be changed any more.</p>
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="min-w-max border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th />
              {board.grid[0]?.map((c) => (
                <th key={c.teamId} className="min-w-[7rem] px-1 text-left font-semibold">
                  {teamName.get(c.teamId) ?? ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {board.grid.map((row, r) => (
              <tr key={r}>
                <th className="pr-1 text-right text-xs font-medium text-neutral-500">R{r + 1}</th>
                {row.map((c) => (
                  <td key={c.teamId} className="rounded-md border border-neutral-200 px-2 py-1.5 dark:border-neutral-800">
                    {c.playerId ? playerName(data.players.get(c.playerId)) : <span className="text-neutral-400">#{c.overall}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
