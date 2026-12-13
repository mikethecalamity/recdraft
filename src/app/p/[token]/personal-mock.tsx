"use client";

import { MockDraftEditor } from "@/components/mock-draft-editor";
import type { CaptainMockData } from "@/lib/board-data";
import { clearPersonalMock, savePersonalMock, sharePersonalMock } from "./actions";

/** An invited person's (or admin's) own private mock draft. */
export function PersonalMock({ token, mock }: { token: string; mock: CaptainMockData }) {
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-violet-50 px-4 py-2 text-sm text-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
        Your own practice draft: only you and your league admins can see it. Put players where you think they&apos;ll go. It closes when the
        real draft starts.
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
        savedMessage="Saved. Only you and your league admins can see it."
        onSave={(m) => savePersonalMock(token, m.order, m.picks)}
        onDelete={() => clearPersonalMock(token)}
        onShare={() => sharePersonalMock(token)}
      />
    </div>
  );
}
