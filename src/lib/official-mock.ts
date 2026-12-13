import "server-only";
import type { MockPick } from "./mock";
import { createAdminClient } from "./supabase/server";

export interface OfficialMock {
  team_order: string[];
  picks: MockPick[];
  updated_at: string;
  /** Someone's own mock that an admin promoted (null: the season's own official row) */
  personalId: string | null;
  /** Whose it is, when promoted */
  name: string | null;
}

/**
 * The season's official mock draft: the promoted personal mock if there is one (shown live as its
 * owner edits it), else the old official row (mock_drafts, team_id null). Server key: personal mocks
 * aren't readable otherwise; callers have already decided the viewer may see this season.
 */
export async function officialMock(season: { id: string; official_mock_id?: string | null }): Promise<OfficialMock | null> {
  const db = createAdminClient();
  if (season.official_mock_id) {
    const { data } = await db
      .from("personal_mocks")
      .select("id, name, team_order, picks, updated_at, created_at")
      .eq("id", season.official_mock_id)
      .maybeSingle<{ id: string; name: string; team_order: string[]; picks: MockPick[]; updated_at: string | null; created_at: string }>();
    if (data && data.team_order.length) {
      return { team_order: data.team_order, picks: data.picks, updated_at: data.updated_at ?? data.created_at, personalId: data.id, name: data.name };
    }
    if (data) return null;
  }
  const { data: row } = await db
    .from("mock_drafts")
    .select("team_order, picks, updated_at")
    .eq("season_id", season.id)
    .is("team_id", null)
    .maybeSingle<{ team_order: string[]; picks: MockPick[]; updated_at: string }>();
  return row ? { ...row, personalId: null, name: null } : null;
}
