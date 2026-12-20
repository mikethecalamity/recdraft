"use client";

import type { ComponentProps } from "react";
import { MockDraftEditor } from "@/components/mock-draft-editor";
import { deleteMockDraft, saveMockDraft } from "../../league-mock-actions";

/** The league admins' mock draft: saved to the season and shown on the draft board. */
export function AdminMockEditor({
  leagueSlug,
  seasonSlug,
  ...props
}: { leagueSlug: string; seasonSlug: string } & Omit<ComponentProps<typeof MockDraftEditor>, "onSave" | "onDelete">) {
  return (
    <MockDraftEditor
      {...props}
      onSave={(m) => saveMockDraft(leagueSlug, seasonSlug, m.order, m.picks)}
      onDelete={() => deleteMockDraft(leagueSlug, seasonSlug)}
    />
  );
}
