"use server";

import { refresh } from "next/cache";
import { requireLeagueAdmin } from "@/lib/auth";
import { PHOTO_BUCKET } from "@/lib/photos";
import { createAdminClient } from "@/lib/supabase/server";
import { cleanUrl } from "@/lib/url";
import type { CountMode, CustomField, DraftFormat, FieldType, FormState, OrderMode, Position } from "@/lib/types";

// Every action re-checks that the caller admins this league; row-level security
// enforces the same thing again in the database.

export async function saveLeagueSettings(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase } = await requireLeagueAdmin(slug);

  const name = String(formData.get("name") ?? "").trim();
  const rounds = Number(formData.get("rounds"));
  if (!name) return { error: "The league needs a name." };
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 30) return { error: "Rounds must be between 1 and 30." };
  const teamCount = Number(formData.get("team_count"));
  if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > 64) return { error: "Teams must be between 2 and 64." };
  const homepage = cleanUrl(formData.get("homepage_url"));
  if ("error" in homepage) return { error: homepage.error };

  const { error } = await supabase
    .from("leagues")
    .update({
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
    })
    .eq("id", league.id);
  if (error) return { error: "Couldn't save settings." };

  refresh();
  return { message: "Saved. New seasons will start with these settings." };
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
  input: { id?: string; name: string; type: FieldType; options: string[] },
): Promise<SaveResult> {
  const { league, supabase } = await requireLeagueAdmin(slug);

  const name = input.name.trim();
  const type = oneOf<FieldType>(input.type, ["number", "text", "choice"], "text");
  const options = type === "choice" ? [...new Set(input.options.map((o) => o.trim()).filter(Boolean))] : [];
  if (!name) return { error: "Name the field." };
  if (type === "choice" && options.length < 2) return { error: "Add at least 2 choices." };

  const row = { name, type, options };
  const result = input.id
    ? await supabase.from("custom_fields").update(row).eq("id", input.id).eq("league_id", league.id).select("id").single<CustomField>()
    : await supabase
        .from("custom_fields")
        .insert({ ...row, league_id: league.id, sort_order: await nextSortOrder(supabase, "custom_fields", league.id) })
        .select("id")
        .single<CustomField>();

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

/** Sets (or with null, removes) the league logo, deleting the old file. */
export async function setLeagueLogo(slug: string, path: string | null): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  if (path && !path.startsWith(`${league.id}/logo-`)) return { error: "Invalid logo." };
  const { error } = await supabase.from("leagues").update({ logo_path: path }).eq("id", league.id);
  if (error) return { error: "Couldn't save the logo." };
  if (league.logo_path && league.logo_path !== path) {
    await createAdminClient().storage.from(PHOTO_BUCKET).remove([league.logo_path]);
  }
  refresh();
  return {};
}
