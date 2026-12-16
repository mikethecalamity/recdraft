"use server";

import { refresh } from "next/cache";
import { requireLeagueAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/activity";
import { diffSettings } from "@/lib/setting-changes";
import { leagueSettingsView, contactRulesView, privacyView } from "@/lib/settings-view";
import { PHOTO_BUCKET } from "@/lib/photos";
import { createAdminClient } from "@/lib/supabase/server";
import { parseTradeApproval } from "@/lib/trade-approval";
import { cleanUrl } from "@/lib/url";
import type { CountMode, CustomField, DraftFormat, FieldType, FormState, OrderMode, Position } from "@/lib/types";

// Every action re-checks that the caller admins this league; row-level security
// enforces the same thing again in the database.

export async function saveLeagueSettings(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);

  const name = String(formData.get("name") ?? "").trim();
  const rounds = Number(formData.get("rounds"));
  if (!name) return { error: "The league needs a name." };
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 30) return { error: "Rounds must be between 1 and 30." };
  const teamCount = Number(formData.get("team_count"));
  if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > 64) return { error: "Teams must be between 2 and 64." };
  const homepage = cleanUrl(formData.get("homepage_url"));
  if ("error" in homepage) return { error: homepage.error };

  const settings = {
    name,
    homepage_url: homepage.url,
    team_count: teamCount,
    rounds,
    format: oneOf<DraftFormat>(formData.get("format"), ["snake", "linear"], "snake"),
    reverse_final_round: formData.get("reverse_final_round") === "on",
    captain_on_team: formData.get("captain_on_team") === "on",
    count_mode: oneOf<CountMode>(formData.get("count_mode"), ["exact", "at_least"], "exact"),
    order_mode: oneOf<OrderMode>(formData.get("order_mode"), ["shuffle", "fixed"], "shuffle"),
    positions_enabled: formData.get("positions_enabled") === "on",
  };
  let { error } = await supabase
    .from("leagues")
    .update({
      ...settings,
      name_sort: formData.get("name_sort") === "last" ? "last" : "first",
      trade_approval: parseTradeApproval(formData.get("trade_approval")),
    })
    .eq("id", league.id);
  // Before the newer columns exist (migration not applied yet): save the rest
  if (error?.code === "PGRST204") ({ error } = await supabase.from("leagues").update(settings).eq("id", league.id));
  if (error) return { error: "Couldn't save settings." };

  refresh();
  const after = {
    ...league,
    ...settings,
    name_sort: formData.get("name_sort") === "last" ? "last" : "first",
    trade_approval: parseTradeApproval(formData.get("trade_approval")),
  };
  await logAdminAction(league, user, "league_settings_saved", {
    dedupeMinutes: 10,
    changes: diffSettings(leagueSettingsView(league), leagueSettingsView(after)),
  });
  return { message: "Saved. New seasons start with these settings." };
}

/** The Contact info card: what players need to be checked in, and captains before the draft */
export async function saveContactSettings(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);
  const values = {
    require_player_phone: formData.get("require_player_phone") === "on",
    require_player_email: formData.get("require_player_email") === "on",
    require_captain_phone: formData.get("require_captain_phone") === "on",
    require_captain_email: formData.get("require_captain_email") === "on",
    captains_see_contact: (["phone", "email", "both"] as const).find((v) => v === formData.get("captains_see_contact")) ?? "both",
  };
  const { error } = await supabase.from("leagues").update(values).eq("id", league.id);
  if (error?.code === "PGRST204") return { error: "Almost ready: try again in a minute." };
  if (error) return { error: "Couldn't save settings." };
  refresh();
  await logAdminAction(league, user, "league_settings_saved", {
    dedupeMinutes: 10,
    changes: diffSettings(contactRulesView(league), contactRulesView({ ...league, ...values })),
  });
  return { message: "Saved." };
}

/** The Privacy card: photos on boards, last names in public, and whose contact info captains see after lock. */
export async function savePrivacySettings(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);
  const showPhotos = formData.get("show_photos") === "on";
  let { error } = await supabase
    .from("leagues")
    .update({
      show_photos: showPhotos,
      captains_see_all_contacts: formData.get("captains_see_all_contacts") === "all",
      public_last_names: formData.get("public_last_names") === "on",
    })
    .eq("id", league.id);
  // Before the newer column exists (migration not applied yet): save the rest
  if (error?.code === "PGRST204") ({ error } = await supabase.from("leagues").update({ show_photos: showPhotos }).eq("id", league.id));
  if (error) return { error: "Couldn't save settings." };
  refresh();
  const after = {
    ...league,
    show_photos: showPhotos,
    captains_see_all_contacts: formData.get("captains_see_all_contacts") === "all",
    public_last_names: formData.get("public_last_names") === "on",
  };
  await logAdminAction(league, user, "league_settings_saved", {
    dedupeMinutes: 10,
    changes: diffSettings(privacyView(league), privacyView(after)),
  });
  return { message: "Saved." };
}

export type SaveResult = { id: string; error?: never } | { id?: never; error: string };

/** Creates (no id) or updates a position. Called by the auto-saving editor. */
export async function savePosition(
  slug: string,
  input: { id?: string; name: string; color: string; roster_count: number },
): Promise<SaveResult> {
  const { league, supabase } = await requireLeagueAdmin(slug);

  const name = input.name.trim();
  if (!name) return { error: "Name the position." };
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) return { error: "That isn't a valid hex color." };
  if (!Number.isInteger(input.roster_count) || input.roster_count < 0) return { error: "Per team must be 0 or more." };

  const row = { name, color: input.color.toLowerCase(), roster_count: input.roster_count };
  const result = input.id
    ? await supabase.from("positions").update(row).eq("id", input.id).eq("league_id", league.id).select("id").single<Position>()
    : await supabase
        .from("positions")
        .insert({ ...row, league_id: league.id, sort_order: await nextSortOrder(supabase, "positions", league.id) })
        .select("id")
        .single<Position>();

  if (result.error) return { error: result.error.code === "23505" ? `There's already a ${name} position.` : "Couldn't save." };
  return { id: result.data.id };
}

export async function deletePosition(slug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { error } = await supabase.from("positions").delete().eq("id", id).eq("league_id", league.id);
  return error ? { error: "Couldn't delete that position." } : {};
}

/** Creates (no id) or updates a custom player field. */
export async function saveCustomField(
  slug: string,
  input: { id?: string; name: string; type: FieldType; options: string[]; sortable?: boolean },
): Promise<SaveResult> {
  const { league, supabase } = await requireLeagueAdmin(slug);

  const name = input.name.trim();
  const type = oneOf<FieldType>(input.type, ["number", "text", "choice"], "text");
  const options = type === "choice" ? [...new Set(input.options.map((o) => o.trim()).filter(Boolean))] : [];
  if (!name) return { error: "Name the field." };
  if (type === "choice" && options.length < 2) return { error: "Add at least 2 choices." };

  const base = { name, type, options };
  const save = (row: Record<string, unknown>) =>
    input.id
      ? supabase.from("custom_fields").update(row).eq("id", input.id).eq("league_id", league.id).select("id").single<CustomField>()
      : supabase
          .from("custom_fields")
          .insert({ ...row, league_id: league.id, sort_order: sortOrder })
          .select("id")
          .single<CustomField>();
  const sortOrder = input.id ? 0 : await nextSortOrder(supabase, "custom_fields", league.id);
  let result = await save({ ...base, sortable: !!input.sortable });
  // Before the sortable column exists (migration not applied yet)
  if (result.error?.code === "PGRST204") result = await save(base);

  if (result.error) return { error: result.error.code === "23505" ? `There's already a field called ${name}.` : "Couldn't save." };
  return { id: result.data.id };
}

export async function deleteCustomField(slug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { error } = await supabase.from("custom_fields").delete().eq("id", id).eq("league_id", league.id);
  return error ? { error: "Couldn't delete that field." } : {};
}

type Db = Awaited<ReturnType<typeof requireLeagueAdmin>>["supabase"];

async function nextSortOrder(supabase: Db, table: "positions" | "custom_fields", leagueId: string): Promise<number> {
  const { data } = await supabase
    .from(table)
    .select("sort_order")
    .eq("league_id", leagueId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle<{ sort_order: number }>();
  return (data?.sort_order ?? 0) + 1;
}

function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** One-time URL the browser uploads the (resized) league logo to. */
export async function createLogoUpload(slug: string): Promise<{ path: string; token: string } | { error: string }> {
  const { league } = await requireLeagueAdmin(slug);
  const path = `${league.id}/logo-${crypto.randomUUID().slice(0, 8)}.png`;
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Couldn't start the upload." };
  return { path, token: data.token };
}

/** Deletes a logo file once neither the league nor any season uses it. */
async function removeLogoIfUnused(leagueId: string, path: string | null) {
  if (!path) return;
  const db = createAdminClient();
  const [{ count: leagues }, { count: seasons }] = await Promise.all([
    db.from("leagues").select("id", { count: "exact", head: true }).eq("logo_path", path),
    db.from("seasons").select("id", { count: "exact", head: true }).eq("league_id", leagueId).eq("logo_path", path),
  ]);
  if (!leagues && !seasons) await db.storage.from(PHOTO_BUCKET).remove([path]);
}

/** Sets (or with null, removes) the league logo. Seasons keep the logo they have; new seasons get this one. */
export async function setLeagueLogo(slug: string, path: string | null): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  if (path && !path.startsWith(`${league.id}/logo-`)) return { error: "Invalid logo." };
  const { error } = await supabase.from("leagues").update({ logo_path: path }).eq("id", league.id);
  if (error) return { error: "Couldn't save the logo." };
  if (league.logo_path !== path) await removeLogoIfUnused(league.id, league.logo_path);
  refresh();
  return {};
}

/**
 * Sets a season's logo: an uploaded one, "league" for the league's current
 * logo, or null for none.
 */
export async function setSeasonLogo(slug: string, seasonSlug: string, path: string | "league" | null): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: season } = await supabase
    .from("seasons")
    .select("id, logo_path, archived_at")
    .eq("league_id", league.id)
    .eq("slug", seasonSlug)
    .maybeSingle<{ id: string; logo_path: string | null; archived_at: string | null }>();
  if (!season) return { error: "Season not found." };
  if (season.archived_at) return { error: "Archived seasons are read-only. Unarchive it to make changes." };
  const next = path === "league" ? league.logo_path : path;
  if (next && !next.startsWith(`${league.id}/logo-`)) return { error: "Invalid logo." };
  // Seasons are only written with the server key (there's no admin update policy on them)
  const { error } = await createAdminClient().from("seasons").update({ logo_path: next }).eq("id", season.id);
  if (error) return { error: "Couldn't save the logo." };
  if (season.logo_path !== next) await removeLogoIfUnused(league.id, season.logo_path);
  refresh();
  return {};
}

/** Private: only this league's admins and site admins can see the league, its seasons and boards. */
export async function setLeaguePrivate(slug: string, isPrivate: boolean): Promise<{ error?: string }> {
  const { league } = await requireLeagueAdmin(slug);
  const { error } = await createAdminClient().from("leagues").update({ is_private: isPrivate }).eq("id", league.id);
  if (error) return { error: "Couldn't save that." };
  refresh();
  return {};
}
