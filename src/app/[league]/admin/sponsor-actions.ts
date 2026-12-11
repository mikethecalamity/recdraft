"use server";

import { refresh } from "next/cache";
import { requireLeagueAdmin } from "@/lib/auth";
import { PHOTO_BUCKET } from "@/lib/photos";
import type { SponsorTile } from "@/lib/sponsor-tile";
import type { SponsorRow } from "@/lib/sponsors";
import { createAdminClient } from "@/lib/supabase/server";
import { cleanUrl } from "@/lib/url";

type Result = { error?: string };

/**
 * Who's editing which list: the league's (no season) or one season's own list.
 * Archived seasons are read-only.
 */
async function listCtx(slug: string, seasonSlug?: string) {
  const { league } = await requireLeagueAdmin(slug);
  const db = createAdminClient();
  if (!seasonSlug) return { league, db, seasonId: null as string | null };
  const { data: season } = await db
    .from("seasons")
    .select("id, archived_at")
    .eq("league_id", league.id)
    .eq("slug", seasonSlug)
    .maybeSingle<{ id: string; archived_at: string | null }>();
  if (!season) return { error: "Season not found." };
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  return { league, db, seasonId: season.id as string | null };
}

/** PostgREST filter for one list: the league's (season_id is null) or a season's */
const listFilter = (leagueId: string, seasonId: string | null) =>
  seasonId ? `league_id.eq.${leagueId},season_id.eq.${seasonId}` : `league_id.eq.${leagueId},season_id.is.null`;

/** A signed upload for a new sponsor logo (PNG, resized in the browser first). */
export async function createSponsorUpload(slug: string): Promise<{ path: string; token: string } | { error: string }> {
  const { league } = await requireLeagueAdmin(slug);
  const path = `${league.id}/sponsor-${crypto.randomUUID().slice(0, 8)}.png`;
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Couldn't start the upload." };
  return { path, token: data.token };
}

function cleanFields(input: { name: string; link: string; tile: SponsorTile }) {
  const name = input.name.trim().slice(0, 100);
  if (!name) return { error: "Give the sponsor a name." } as const;
  const link = cleanUrl(input.link);
  if ("error" in link) return { error: link.error } as const;
  if (input.tile !== "light" && input.tile !== "dark") return { error: "Pick a background." } as const;
  return { name, link_url: link.url, tile: input.tile } as const;
}

export async function addSponsor(
  slug: string,
  seasonSlug: string | undefined,
  input: { name: string; link: string; tile: SponsorTile; path: string },
): Promise<Result & { sponsor?: SponsorRow }> {
  const ctx = await listCtx(slug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { league, db, seasonId } = ctx;
  if (!input.path.startsWith(`${league.id}/sponsor-`)) return { error: "Invalid logo." };
  const fields = cleanFields(input);
  if ("error" in fields) return { error: fields.error };
  const { data: last } = await db
    .from("sponsors")
    .select("sort_order")
    .or(`and(${listFilter(league.id, seasonId)})`)
    .order("sort_order", { ascending: false })
    .limit(1)
    .returns<{ sort_order: number }[]>();
  const { data, error } = await db
    .from("sponsors")
    .insert({ league_id: league.id, season_id: seasonId, logo_path: input.path, sort_order: (last?.[0]?.sort_order ?? 0) + 1, ...fields })
    .select("*")
    .single<SponsorRow>();
  if (error || !data) return { error: "Couldn't add the sponsor." };
  refresh();
  return { sponsor: data };
}

export async function updateSponsor(
  slug: string,
  seasonSlug: string | undefined,
  id: string,
  input: { name: string; link: string; tile: SponsorTile },
): Promise<Result> {
  const ctx = await listCtx(slug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const fields = cleanFields(input);
  if ("error" in fields) return { error: fields.error };
  const { error } = await ctx.db
    .from("sponsors")
    .update(fields)
    .eq("id", id)
    .or(`and(${listFilter(ctx.league.id, ctx.seasonId)})`);
  if (error) return { error: "Couldn't save." };
  refresh();
  return {};
}

/** Saves the list's order (ids, first to last). */
export async function reorderSponsors(slug: string, seasonSlug: string | undefined, ids: string[]): Promise<Result> {
  const ctx = await listCtx(slug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  for (const [i, id] of ids.entries()) {
    await ctx.db
      .from("sponsors")
      .update({ sort_order: i + 1 })
      .eq("id", id)
      .or(`and(${listFilter(ctx.league.id, ctx.seasonId)})`);
  }
  refresh();
  return {};
}

export async function deleteSponsor(slug: string, seasonSlug: string | undefined, id: string): Promise<Result> {
  const ctx = await listCtx(slug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { db, league, seasonId } = ctx;
  const { data: row } = await db
    .from("sponsors")
    .select("logo_path")
    .eq("id", id)
    .or(`and(${listFilter(league.id, seasonId)})`)
    .maybeSingle<{ logo_path: string }>();
  if (!row) return { error: "Sponsor not found." };
  const { error } = await db.from("sponsors").delete().eq("id", id);
  if (error) return { error: "Couldn't remove it." };
  // Seasons' own lists start as copies sharing logo files: delete the file once nothing uses it
  const { count } = await db.from("sponsors").select("id", { count: "exact", head: true }).eq("logo_path", row.logo_path);
  if (!count) await db.storage.from(PHOTO_BUCKET).remove([row.logo_path]);
  refresh();
  return {};
}

/**
 * A season uses the league's sponsors or its own list. Switching to its own list the
 * first time starts it as a copy of the league's.
 */
export async function setSeasonOwnSponsors(slug: string, seasonSlug: string, own: boolean): Promise<Result> {
  const ctx = await listCtx(slug, seasonSlug);
  if ("error" in ctx) return { error: ctx.error };
  const { db, league, seasonId } = ctx;
  if (own) {
    const { count } = await db.from("sponsors").select("id", { count: "exact", head: true }).eq("season_id", seasonId!);
    if (!count) {
      const { data: leagueList } = await db
        .from("sponsors")
        .select("*")
        .eq("league_id", league.id)
        .is("season_id", null)
        .returns<SponsorRow[]>();
      if (leagueList?.length) {
        await db.from("sponsors").insert(
          leagueList.map((s) => ({
            league_id: league.id,
            season_id: seasonId,
            name: s.name,
            link_url: s.link_url,
            logo_path: s.logo_path,
            tile: s.tile,
            sort_order: s.sort_order,
          })),
        );
      }
    }
  }
  const { error } = await db.from("seasons").update({ own_sponsors: own }).eq("id", seasonId!);
  if (error) return { error: "Couldn't save that." };
  refresh();
  return {};
}
