"use server";

import { refresh } from "next/cache";
import type { MockPick } from "@/lib/mock";
import { saveLeagueMock } from "@/lib/mock-editor-data";
import { loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import type { Season } from "@/lib/types";
import { logActivity, mockLinkLabel } from "@/lib/activity";

/** Saves the league's mock draft from a guest link (only until the draft starts). */
export async function saveGuestMock(token: string, order: string[], picks: MockPick[]): Promise<{ error?: string }> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return { error: "This link doesn't work anymore." };
  const db = createAdminClient();
  const { data: link } = await db
    .from("mock_draft_links")
    .select("season_id, name, email, phone")
    .eq("token", token)
    .maybeSingle<{ season_id: string; name: string | null; email: string | null; phone: string | null }>();
  if (!link) return { error: "This link doesn't work anymore." };
  const { data: season } = await db.from("seasons").select("*").eq("id", link.season_id).maybeSingle<Season>();
  if (!season || season.status !== "setup" || season.archived_at) return { error: "The draft has started, so the mock draft is closed." };
  const r = await saveLeagueMock(db, await loadSeasonData(db, season), order, picks, null);
  if (!r.error) {
    await logActivity({
      leagueId: season.league_id,
      seasonId: season.id,
      kind: "guest_mock_saved",
      actorType: "guest",
      actorLabel: mockLinkLabel(link),
    });
    refresh();
  }
  return r;
}
