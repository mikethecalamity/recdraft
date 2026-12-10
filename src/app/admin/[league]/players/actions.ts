"use server";

import { redirect } from "next/navigation";
import { requireLeagueAdmin } from "@/lib/auth";
import { slugify, uniqueSlug } from "@/lib/draft/util";
import { PHOTO_BUCKET } from "@/lib/photos";
import { readPlayersCsv, type FieldValues } from "@/lib/player-import";
import { createAdminClient } from "@/lib/supabase/server";
import type { CustomField, FormState, Player } from "@/lib/types";

type Admin = Awaited<ReturnType<typeof requireLeagueAdmin>>;

async function leagueFields({ league, supabase }: Admin): Promise<CustomField[]> {
  const { data } = await supabase.from("custom_fields").select("*").eq("league_id", league.id).returns<CustomField[]>();
  return data ?? [];
}

async function leagueSlugs({ league, supabase }: Admin): Promise<string[]> {
  const { data } = await supabase.from("players").select("slug").eq("league_id", league.id).returns<{ slug: string }[]>();
  return (data ?? []).map((p) => p.slug);
}

/** Keeps only known fields, with values of the right type. Empty values are dropped. */
function cleanFieldValues(fields: CustomField[], raw: Record<string, unknown>): { values: FieldValues } | { error: string } {
  const values: FieldValues = {};
  for (const field of fields) {
    const v = raw[field.id];
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const s = String(v).trim();
    if (field.type === "number") {
      const n = Number(s);
      if (!Number.isFinite(n)) return { error: `${field.name} must be a number.` };
      values[field.id] = n;
    } else if (field.type === "choice") {
      if (!field.options.includes(s)) return { error: `${field.name} must be one of ${field.options.join(", ")}.` };
      values[field.id] = s;
    } else {
      values[field.id] = s;
    }
  }
  return { values };
}

function cleanEmail(email: string | undefined): { email: string | null } | { error: string } {
  const e = (email ?? "").trim();
  if (!e) return { email: null };
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? { email: e } : { error: "That email doesn't look right." };
}

export type PlayerRowInput = {
  id?: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  field_values: Record<string, string>;
};
export type SavePlayerResult = { id: string; slug: string; error?: never } | { error: string; id?: never; slug?: never };

/** Creates (no id) or updates one player from the bulk-edit table. */
export async function savePlayerRow(slug: string, input: PlayerRowInput): Promise<SavePlayerResult> {
  const admin = await requireLeagueAdmin(slug);
  const { league, supabase } = admin;

  const first = input.first_name.trim();
  if (!first) return { error: "First name is required." };
  const fv = cleanFieldValues(await leagueFields(admin), input.field_values);
  if ("error" in fv) return { error: fv.error };
  const em = cleanEmail(input.email);
  if ("error" in em) return { error: em.error };

  const row = { first_name: first, last_name: input.last_name.trim(), field_values: fv.values };
  let player: Pick<Player, "id" | "slug">;

  if (input.id) {
    const { data, error } = await supabase
      .from("players")
      .update(row)
      .eq("id", input.id)
      .eq("league_id", league.id)
      .select("id, slug")
      .single<Player>();
    if (error) return { error: "Couldn't save." };
    player = data;
  } else {
    const newSlug = uniqueSlug(slugify(first, row.last_name), await leagueSlugs(admin));
    const { data, error } = await supabase
      .from("players")
      .insert({ ...row, slug: newSlug, league_id: league.id })
      .select("id, slug")
      .single<Player>();
    if (error) return { error: "Couldn't add the player." };
    player = data;
  }

  const { error: contactError } = await supabase
    .from("player_contacts")
    .upsert({ player_id: player.id, email: em.email, phone: input.phone.trim() || null });
  if (contactError) return { error: "Saved, but couldn't save the contact info." };

  return { id: player.id, slug: player.slug };
}

export async function deletePlayer(slug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: player } = await supabase.from("players").select("photo_path").eq("id", id).eq("league_id", league.id).single<Player>();
  const { error } = await supabase.from("players").delete().eq("id", id).eq("league_id", league.id);
  if (error) {
    return { error: error.code === "23503" ? "This player has been drafted, so they can't be deleted." : "Couldn't delete." };
  }
  if (player?.photo_path) await createAdminClient().storage.from(PHOTO_BUCKET).remove([player.photo_path]);
  return {};
}

export type ImportPreview = {
  errors: string[];
  warnings: string[];
  added: string[];
  updated: string[];
};

function displayName(p: { first_name?: string; last_name?: string; slug: string }) {
  return [p.first_name, p.last_name].filter(Boolean).join(" ") || p.slug;
}

/** Reads the CSV and reports what importing it would do, without changing anything. */
export async function previewImport(slug: string, csv: string): Promise<ImportPreview> {
  const admin = await requireLeagueAdmin(slug);
  const { players, errors, warnings } = readPlayersCsv(csv, await leagueFields(admin), await leagueSlugs(admin));
  return {
    errors,
    warnings,
    added: players.filter((p) => p.isNew).map(displayName),
    updated: players.filter((p) => !p.isNew).map(displayName),
  };
}

/** Applies a CSV import. Re-reads the file on the server so the preview can't be tampered with. */
export async function importPlayers(slug: string, csv: string): Promise<{ error?: string; added?: number; updated?: number }> {
  const admin = await requireLeagueAdmin(slug);
  const { league, supabase } = admin;
  const { players, errors } = readPlayersCsv(csv, await leagueFields(admin), await leagueSlugs(admin));
  if (errors.length) return { error: "Fix the problems in the file first." };

  const { data: existing } = await supabase
    .from("players")
    .select("id, slug, first_name, last_name, field_values")
    .eq("league_id", league.id)
    .returns<Player[]>();
  const bySlug = new Map((existing ?? []).map((p) => [p.slug, p]));

  // Players: new rows, and existing rows with only the filled-in columns changed.
  // Matched on (league_id, slug); every row has the same keys so bulk upsert
  // never fills a missing column with null.
  const rows = players.map((p) => {
    const current = bySlug.get(p.slug);
    return {
      league_id: league.id,
      slug: p.slug,
      first_name: p.first_name ?? current?.first_name ?? "",
      last_name: p.last_name ?? current?.last_name ?? "",
      field_values: { ...(current?.field_values ?? {}), ...p.field_values },
    };
  });
  const { data: saved, error } = await supabase
    .from("players")
    .upsert(rows, { onConflict: "league_id,slug" })
    .select("id, slug")
    .returns<Pick<Player, "id" | "slug">[]>();
  if (error || !saved) return { error: "The import failed; nothing was changed." };

  // Contacts: only where the file has an email or phone
  const ids = new Map(saved.map((p) => [p.slug, p.id]));
  const withContact = players.filter((p) => p.email || p.phone);
  if (withContact.length) {
    const { data: currentContacts } = await supabase
      .from("player_contacts")
      .select("player_id, email, phone")
      .in("player_id", withContact.map((p) => ids.get(p.slug)!))
      .returns<{ player_id: string; email: string | null; phone: string | null }[]>();
    const contactById = new Map((currentContacts ?? []).map((c) => [c.player_id, c]));
    const contactRows = withContact.map((p) => {
      const id = ids.get(p.slug)!;
      const current = contactById.get(id);
      return { player_id: id, email: p.email ?? current?.email ?? null, phone: p.phone ?? current?.phone ?? null };
    });
    const { error: contactError } = await supabase.from("player_contacts").upsert(contactRows);
    if (contactError) return { error: "Players were imported, but contact info failed to save. Try the import again." };
  }

  return { added: players.filter((p) => p.isNew).length, updated: players.filter((p) => !p.isNew).length };
}

/** One-time URL the browser uploads a (resized) photo to. */
export async function createPhotoUpload(slug: string, playerId: string): Promise<{ path: string; token: string } | { error: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: player } = await supabase.from("players").select("id").eq("id", playerId).eq("league_id", league.id).maybeSingle();
  if (!player) return { error: "Player not found." };

  const path = `${league.id}/${playerId}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Couldn't start the upload." };
  return { path, token: data.token };
}

/** Points the player at an uploaded photo (or removes it with null), deleting the old file. */
export async function setPlayerPhoto(slug: string, playerId: string, path: string | null): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  if (path && !path.startsWith(`${league.id}/${playerId}-`)) return { error: "Invalid photo." };

  const { data: player } = await supabase
    .from("players")
    .select("photo_path")
    .eq("id", playerId)
    .eq("league_id", league.id)
    .single<Player>();
  const { error } = await supabase.from("players").update({ photo_path: path }).eq("id", playerId).eq("league_id", league.id);
  if (error) return { error: "Couldn't save the photo." };
  if (player?.photo_path && player.photo_path !== path) {
    await createAdminClient().storage.from(PHOTO_BUCKET).remove([player.photo_path]);
  }
  return {};
}

/** Full edit form on a player's page (includes changing their slug). */
export async function updatePlayer(slug: string, playerId: string, _: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireLeagueAdmin(slug);
  const { league, supabase } = admin;

  const first = String(formData.get("first_name") ?? "").trim();
  if (!first) return { error: "First name is required." };
  const newSlug = slugify(String(formData.get("slug") ?? ""));
  if (!newSlug) return { error: "The slug can only use letters, numbers and dashes." };

  const fields = await leagueFields(admin);
  const fv = cleanFieldValues(fields, Object.fromEntries(fields.map((f) => [f.id, formData.get(`field:${f.id}`)])));
  if ("error" in fv) return { error: fv.error };
  const em = cleanEmail(String(formData.get("email") ?? ""));
  if ("error" in em) return { error: em.error };

  const { error } = await supabase
    .from("players")
    .update({ first_name: first, last_name: String(formData.get("last_name") ?? "").trim(), slug: newSlug, field_values: fv.values })
    .eq("id", playerId)
    .eq("league_id", league.id);
  if (error) return { error: error.code === "23505" ? `Another player already uses the slug "${newSlug}".` : "Couldn't save." };

  const { error: contactError } = await supabase
    .from("player_contacts")
    .upsert({ player_id: playerId, email: em.email, phone: String(formData.get("phone") ?? "").trim() || null });
  if (contactError) return { error: "Saved, but couldn't save the contact info." };

  redirect(`/admin/${league.slug}/players/${newSlug}`);
}
