"use server";

import { refresh } from "next/cache";
import { logActivity } from "@/lib/activity";
import { fitMock, type MockPick } from "@/lib/mock";
import { loadSeasonData } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";
import { linkOrigin } from "@/lib/site-url";
import { newToken } from "@/lib/token";
import type { Season } from "@/lib/types";

type Owner = {
  id: string;
  season_id: string;
  kind: "guest" | "admin";
  name: string;
  user_id: string | null;
  email?: string | null;
  phone?: string | null;
  /** Null: a guest who hasn't confirmed their email yet (nothing opens until they do) */
  verified_at?: string | null;
};

/** The personal mock behind a link, with its season (open for edits only before the draft starts). */
export async function personalMockByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const db = createAdminClient();
  const { data: mock } = await db
    .from("personal_mocks")
    .select("id, season_id, kind, name, user_id, team_order, picks, email, phone, verified_at")
    .eq("token", token)
    .maybeSingle<Owner & { team_order: string[]; picks: MockPick[] }>();
  if (!mock) return null;
  if (mock.verified_at === null) return null;
  const { data: season } = await db.from("seasons").select("*").eq("id", mock.season_id).maybeSingle<Season>();
  return season ? { db, mock, season } : null;
}

export async function savePersonalMock(token: string, order: string[], picks: MockPick[]): Promise<{ error?: string }> {
  const found = await personalMockByToken(token);
  if (!found) return { error: "This link no longer works." };
  const { db, mock, season } = found;
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const data = await loadSeasonData(db, season);
  const teamIds = data.teams.map((t) => t.id);
  if (order.length !== teamIds.length || new Set(order).size !== order.length || !order.every((id) => teamIds.includes(id))) {
    return { error: "The order must include every team exactly once." };
  }
  const fitted = fitMock(data.setup, { order, picks });
  const { error } = await db
    .from("personal_mocks")
    .update({ team_order: fitted.order, picks: fitted.picks, updated_at: new Date().toISOString() })
    .eq("id", mock.id);
  if (error) return { error: "Couldn't save the mock draft." };
  await logActivity({
    leagueId: season.league_id,
    seasonId: season.id,
    kind: "own_mock_saved",
    actorType: mock.kind === "admin" ? "admin" : "guest",
    actorLabel: mock.kind === "admin" ? mock.name : `${mock.name} (own mock draft)`,
    userId: mock.user_id,
    dedupeMinutes: 10,
  });
  refresh();
  return {};
}

/** Clears their mock (the link keeps working, to start over). */
export async function clearPersonalMock(token: string): Promise<{ error?: string }> {
  const found = await personalMockByToken(token);
  if (!found) return { error: "This link no longer works." };
  if (found.season.status === "locked" || found.season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const { error } = await found.db.from("personal_mocks").update({ team_order: [], picks: [], updated_at: null }).eq("id", found.mock.id);
  if (error) return { error: "Couldn't delete it." };
  refresh();
  return {};
}

/** A read-only link to share their mock (its own code, never this editable link) */
export async function sharePersonalMock(token: string): Promise<{ link?: string; error?: string }> {
  const found = await personalMockByToken(token);
  if (!found) return { error: "This link no longer works." };
  const { data } = await found.db
    .from("personal_mocks")
    .select("view_token")
    .eq("id", found.mock.id)
    .maybeSingle<{ view_token: string | null }>();
  let view = data?.view_token;
  if (!view) {
    view = newToken();
    const { error } = await found.db.from("personal_mocks").update({ view_token: view }).eq("id", found.mock.id);
    if (error) return { error: "Couldn't make a link." };
  }
  return { link: `${await linkOrigin()}/v/${view}` };
}

/**
 * Deletes their mock for good: off the admins' Mock drafts page (and no longer the official one),
 * and this link and its share link stop working. Returns the board to go back to.
 */
export async function deletePersonalMock(token: string): Promise<{ board?: string; error?: string }> {
  const found = await personalMockByToken(token);
  if (!found) return { error: "This link no longer works." };
  const { db, mock, season } = found;
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  await db.from("seasons").update({ official_mock_id: null }).eq("id", season.id).eq("official_mock_id", mock.id);
  const { error } = await db.from("personal_mocks").delete().eq("id", mock.id);
  if (error) return { error: "Couldn't delete it." };
  const { data: league } = await db.from("leagues").select("slug").eq("id", season.league_id).maybeSingle<{ slug: string }>();
  return { board: league ? `/${league.slug}/${season.slug}` : "/" };
}
