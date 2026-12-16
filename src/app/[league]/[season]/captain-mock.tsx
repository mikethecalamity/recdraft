"use client";

import { MockDraftEditor } from "@/components/mock-draft-editor";
import type { CaptainMockData } from "@/lib/board-data";
import { deleteCaptainMock, saveCaptainMock, shareCaptainMock } from "./actions";

/** A captain's own private mock draft, before the real draft. */
export function CaptainMock({ leagueSlug, seasonSlug, mock }: { leagueSlug: string; seasonSlug: string; mock: CaptainMockData }) {
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-violet-50 px-4 py-2 text-sm text-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
        Your own practice draft: only you and your league admins can see it. Try out who you might get each round. It closes when the real
        draft starts.
      </p>
      <MockDraftEditor
        teams={mock.teams}
        shape={mock.shape}
        players={mock.players}
        locked={mock.locked}
        limits={mock.limits}
        initial={mock.initial}
        sortData={mock.sortData}
        setup={mock.setup}
        ownTeam={mock.teamId}
        savedMessage="Saved. Only you and your league admins can see it."
        onSave={(m) => saveCaptainMock(leagueSlug, seasonSlug, mock.teamId, m.order, m.picks)}
        onDelete={() => deleteCaptainMock(leagueSlug, seasonSlug, mock.teamId)}
        onShare={() => shareCaptainMock(leagueSlug, seasonSlug, mock.teamId)}
      />
    </div>
  );
}
