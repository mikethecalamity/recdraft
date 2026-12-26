"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { allRows } from "@/lib/all-rows";
import { requireLeagueAdmin } from "@/lib/auth";
import { slugify, uniqueSlug } from "@/lib/draft/util";
import { PHOTO_BUCKET, sourcePath } from "@/lib/photos";
import { findPlayerMatches, type NameMatch, type NamedPlayer } from "@/lib/name-match";
import { contactClashes, emailKey, phoneKey } from "@/lib/contact-keys";
import {
  dropRejected,
  importChanges,
  readPlayersCsv,
  type ImportedPlayer,
  type CurrentPlayer,
  type FieldValues,
  type PlayerChanges,
} from "@/lib/player-import";
import { logAdminAction } from "@/lib/activity";
import { diffSettings } from "@/lib/setting-changes";
import { createAdminClient } from "@/lib/supabase/server";
import type { CustomField, FormState, Player } from "@/lib/types";

type Admin = Awaited<ReturnType<typeof requireLeagueAdmin>>;

async function leagueFields({ league, supabase }: Admin): Promise<CustomField[]> {
  const { data } = await supabase.from("custom_fields").select("*").eq("league_id", league.id).returns<CustomField[]>();
  return data ?? [];
}

/** A player's details as the Activity page lists them ("Email: a → b") */
async function playerState({ supabase }: Admin, id: string, fields: CustomField[]): Promise<Record<string, string> | null> {
  const { data } = await supabase
    .from("players")
    .select("first_name, last_name, slug, field_values, player_contacts(email, phone)")
    .eq("id", id)
    .maybeSingle<{
      first_name: string;
      last_name: string;
      slug: string;
      field_values: Record<string, unknown> | null;
      player_contacts: { email: string | null; phone: string | null } | { email: string | null; phone: string | null }[] | null;
    }>();
  if (!data) return null;
  const c = Array.isArray(data.player_contacts) ? data.player_contacts[0] : data.player_contacts;
  return stateOf(data.first_name, data.last_name, c?.email ?? null, c?.phone ?? null, data.field_values ?? {}, fields, data.slug);
}

function stateOf(
  first: string,
  last: string,
  email: string | null,
  phone: string | null,
  values: Record<string, unknown>,
  fields: CustomField[],
  slug?: string,
): Record<string, string> {
  return {
    "First name": first,
    "Last name": last,
    Email: email ?? "",
    Phone: phone ?? "",
    ...Object.fromEntries(fields.map((f) => [f.name, values[f.id] === undefined || values[f.id] === null ? "" : String(values[f.id])])),
    ...(slug !== undefined ? { "Page address": slug } : {}),
  };
}

const fullName = (first: string, last: string) => `${first} ${last}`.trim();

async function leaguePlayers({ league, supabase }: Admin): Promise<NamedPlayer[] | null> {
  const { data } = await allRows((from, to) =>
    supabase
      .from("players")
      .select("slug, first_name, last_name")
      .eq("league_id", league.id)
      .order("id")
      .range(from, to)
      .returns<NamedPlayer[]>(),
  );
  return data;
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
  /** Set after the admin says "yes, this is a new person" despite a similar name. */
  confirmedNew?: boolean;
};
export type SavePlayerResult =
  | { id: string; slug: string; error?: never; possibleMatches?: never }
  | { error: string; id?: never; slug?: never; possibleMatches?: never }
  /** Not saved: similar names exist. Ask, then resend with confirmedNew. */
  | { possibleMatches: NameMatch[]; id?: never; slug?: never; error?: never };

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
  const phone = input.phone.trim() || null;
  // New player: anyone with the same email or phone (or a similar name) might be them, so ask first
  if (!input.id && !input.confirmedNew) {
    const existing = await currentPlayers(admin);
    if (!existing) return { error: NO_PLAYERS };
    const possibleMatches = findPlayerMatches(first, input.last_name.trim(), em.email, phone, existing);
    if (possibleMatches.length) return { possibleMatches };
  }
  const taken = await contactTaken(admin, input.id ?? null, em.email, phone);
  if (taken) return { error: taken };

  const row = { first_name: first, last_name: input.last_name.trim(), field_values: fv.values };
  const fields = await leagueFields(admin);
  const before = input.id ? await playerState(admin, input.id, fields) : null;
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
    const existing = await leaguePlayers(admin);
    if (!existing) return { error: NO_PLAYERS };
    const newSlug = uniqueSlug(
      slugify(first, row.last_name),
      existing.map((p) => p.slug),
    );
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
  if (contactError) {
    // One email and phone per player in a league
    return {
      error:
        contactError.code === "P0001"
          ? `Saved, but not the contact info: ${contactError.message}`
          : "Saved, but couldn't save the contact info.",
    };
  }

  const name = fullName(first, row.last_name);
  if (before) {
    const changes = diffSettings(before, stateOf(first, row.last_name, em.email, phone, fv.values, fields));
    if (changes.length) await logAdminAction(league, admin.user, "player_edited", { detail: { name, player_id: player.id }, changes });
  } else {
    await logAdminAction(league, admin.user, "player_added", { detail: { name, player_id: player.id } });
  }
  return { id: player.id, slug: player.slug };
}

/**
 * Adding someone who's already in the league (e.g. a player whose info was deleted but who's still in
 * past drafts): this row's info goes onto that player instead, and they're active again, so the old
 * drafts stay tied to them.
 */
export async function reattachPlayer(slug: string, existingSlug: string, input: PlayerRowInput): Promise<SavePlayerResult> {
  const admin = await requireLeagueAdmin(slug);
  const { data: existing } = await admin.supabase
    .from("players")
    .select("id")
    .eq("league_id", admin.league.id)
    .eq("slug", existingSlug)
    .maybeSingle<{ id: string }>();
  if (!existing) return { error: "That player isn't in this league anymore." };
  const saved = await savePlayerRow(slug, { ...input, id: existing.id });
  if (saved.error || saved.possibleMatches) return saved;
  await admin.supabase.from("players").update({ is_active: true }).eq("id", existing.id).eq("league_id", admin.league.id);
  return saved;
}

/**
 * Deletes a player. One who's in a past draft (picks, history, captain) can't leave a hole there, so
 * only their personal info goes: email, phone, photo and custom fields; their name stays on those
 * drafts and they're marked inactive. Anyone else is deleted completely.
 */
export async function deletePlayer(slug: string, id: string): Promise<{ error?: string; kept?: boolean }> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);
  const { data: player } = await supabase
    .from("players")
    .select("photo_path, first_name, last_name")
    .eq("id", id)
    .eq("league_id", league.id)
    .single<Player>();
  if (!player) return { error: "Player not found." };
  const name = fullName(player.first_name, player.last_name);
  const removePhoto = async () => {
    if (player.photo_path) {
      await createAdminClient()
        .storage.from(PHOTO_BUCKET)
        .remove([player.photo_path, sourcePath(player.photo_path)]);
    }
  };
  const { error } = await supabase.from("players").delete().eq("id", id).eq("league_id", league.id);
  if (!error) {
    await removePhoto();
    await logAdminAction(league, user, "player_removed", { detail: { name } });
    return {};
  }
  if (error.code !== "23503") return { error: "Couldn't delete." };

  // In a past draft: keep the name there, drop everything personal
  const db = createAdminClient();
  let { error: clearError } = await db
    .from("players")
    .update({ photo_path: null, photo_crop: null, field_values: {}, is_active: false })
    .eq("id", id)
    .eq("league_id", league.id);
  if (clearError?.code === "PGRST204") {
    ({ error: clearError } = await db.from("players").update({ photo_path: null, field_values: {}, is_active: false }).eq("id", id));
  }
  if (clearError) return { error: "Couldn't remove their info." };
  await db.from("player_contacts").delete().eq("player_id", id);
  await removePhoto();
  await logAdminAction(league, user, "player_removed", { detail: { name, kept: true } });
  return { kept: true };
}

export type ImportPreview = {
  errors: string[];
  warnings: string[];
  added: string[];
  /** Existing players the file changes: only the differing values, before → after */
  changed: PlayerChanges[];
  /** Existing players in the file with nothing different */
  unchanged: number;
  /** New rows whose names look like existing players; the admin answers each. */
  duplicates: { line: number; name: string; matches: NameMatch[] }[];
};

function displayName(p: { first_name?: string; last_name?: string; slug: string }) {
  return [p.first_name, p.last_name].filter(Boolean).join(" ") || p.slug;
}

const NO_PLAYERS = "Couldn't read the league's players, so nothing was changed. Try again.";

/**
 * The league's players with their contact info, for finding duplicates and comparing an import against. null when they
 * couldn't all be read: with some missing, an import would overwrite them or blank their contact info.
 */
async function currentPlayers(admin: Admin): Promise<(CurrentPlayer & { id: string })[] | null> {
  const { data } = await allRows((from, to) =>
    admin.supabase
      .from("players")
      .select("id, slug, first_name, last_name, field_values, player_contacts(email, phone)")
      .eq("league_id", admin.league.id)
      .order("id")
      .range(from, to)
      .returns<
        (Omit<CurrentPlayer, "email" | "phone"> & { id: string; player_contacts: { email: string | null; phone: string | null } | null })[]
      >(),
  );
  return data && data.map((p) => ({ ...p, email: p.player_contacts?.email ?? null, phone: p.player_contacts?.phone ?? null }));
}

/** Who else in the league already has this email or phone (one of each per player). */
async function contactTaken(admin: Admin, playerId: string | null, email: string | null, phone: string | null): Promise<string | null> {
  if (!emailKey(email) && !phoneKey(phone)) return null;
  const current = await currentPlayers(admin);
  if (!current) return NO_PLAYERS;
  for (const c of current) {
    if (c.id === playerId) continue;
    const name = `${c.first_name} ${c.last_name}`.trim();
    if (emailKey(email) && emailKey(c.email) === emailKey(email)) return `${name} already has that email. Each player needs their own.`;
    if (phoneKey(phone) && phoneKey(c.phone) === phoneKey(phone))
      return `${name} already has that phone number. Each player needs their own.`;
  }
  return null;
}

/** One email and phone per player in a league: problems the import would cause. */
function importClashes(players: ImportedPlayer[], current: CurrentPlayer[]): string[] {
  const bySlug = new Map(current.map((c) => [c.slug, c]));
  const inFile = new Set(players.map((p) => p.slug));
  const name = (first?: string, last?: string) => `${first ?? ""} ${last ?? ""}`.trim();
  return contactClashes(
    players.map((p) => {
      const c = bySlug.get(p.slug);
      return {
        slug: p.slug,
        name: name(p.first_name ?? c?.first_name, p.last_name ?? c?.last_name),
        email: p.email ?? c?.email ?? null,
        phone: p.phone ?? c?.phone ?? null,
      };
    }),
    current
      .filter((c) => !inFile.has(c.slug))
      .map((c) => ({ slug: c.slug, name: name(c.first_name, c.last_name), email: c.email, phone: c.phone })),
  );
}

/**
 * Reads the CSV and reports what importing it would do, without changing
 * anything: new players, and before → after for every value that changes.
 */
export async function previewImport(slug: string, csv: string, sameAs: Record<number, string> = {}): Promise<ImportPreview> {
  const admin = await requireLeagueAdmin(slug);
  const fields = await leagueFields(admin);
  const current = await currentPlayers(admin);
  if (!current) return { errors: [NO_PLAYERS], warnings: [], added: [], changed: [], unchanged: 0, duplicates: [] };

  const read = readPlayersCsv(csv, fields, current, sameAs);
  const { players, warnings } = read;
  const errors = read.errors.length ? read.errors : importClashes(players, current);
  const changed = importChanges(players, current, fields);
  return {
    errors,
    warnings,
    added: players.filter((p) => p.isNew).map(displayName),
    changed,
    unchanged: players.filter((p) => !p.isNew).length - changed.length,
    duplicates: players
      .filter((p) => p.possibleMatches.length)
      .map((p) => ({ line: p.line, name: displayName(p), matches: p.possibleMatches })),
  };
}

/**
 * Applies a CSV import. Re-reads the file on the server so the preview can't be
 * tampered with. `sameAs`: line → existing slug ("same person") or "" ("new").
 */
export async function importPlayers(
  slug: string,
  csv: string,
  sameAs: Record<number, string> = {},
  /** Changes the admin unticked: player slug → change keys to leave as they are */
  rejected: Record<string, string[]> = {},
): Promise<{ error?: string; added?: number; updated?: number }> {
  const admin = await requireLeagueAdmin(slug);
  const { league, supabase } = admin;
  const current = await currentPlayers(admin);
  if (!current) return { error: NO_PLAYERS };
  const read = readPlayersCsv(csv, await leagueFields(admin), current, sameAs);
  const players = dropRejected(read.players, rejected);
  const errors = read.errors.length ? read.errors : importClashes(players, current);
  if (errors.length) return { error: errors[0] };
  if (players.some((p) => p.possibleMatches.length)) return { error: "Answer the possible duplicates first." };

  const bySlug = new Map(current.map((p) => [p.slug, p]));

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
  const { error } = await supabase.from("players").upsert(rows, { onConflict: "league_id,slug" });
  if (error) return { error: "The import failed; nothing was changed." };

  // Contacts: only where the file has an email or phone
  const withContact = players.filter((p) => p.email || p.phone);
  if (withContact.length) {
    // Read back for the new players' ids
    const { data: saved } = await allRows((from, to) =>
      supabase
        .from("players")
        .select("id, slug")
        .eq("league_id", league.id)
        .order("id")
        .range(from, to)
        .returns<Pick<Player, "id" | "slug">[]>(),
    );
    if (!saved) return { error: "Players were imported, but contact info failed to save. Try the import again." };
    const ids = new Map(saved.map((p) => [p.slug, p.id]));
    const contactRows = withContact.map((p) => {
      const before = bySlug.get(p.slug);
      return { player_id: ids.get(p.slug)!, email: p.email ?? before?.email ?? null, phone: p.phone ?? before?.phone ?? null };
    });
    const { error: contactError } = await supabase.from("player_contacts").upsert(contactRows);
    if (contactError) {
      return {
        error:
          contactError.code === "P0001"
            ? `Players were imported, but contact info couldn't be saved: ${contactError.message}`
            : "Players were imported, but contact info failed to save. Try the import again.",
      };
    }
  }

  const added = players.filter((p) => p.isNew);
  const updated = players.filter((p) => !p.isNew);
  const named = (p: ImportedPlayer) =>
    fullName(p.first_name ?? bySlug.get(p.slug)?.first_name ?? "", p.last_name ?? bySlug.get(p.slug)?.last_name ?? "");
  await logAdminAction(league, admin.user, "players_imported", {
    detail: {
      added: added.length,
      updated: updated.length,
      names: added.map(named).slice(0, 50),
      updatedNames: updated.map(named).slice(0, 50),
    },
  });
  return { added: added.length, updated: updated.length };
}

/** One-time URL the browser uploads a (resized) photo to. */
export async function createPhotoUpload(
  slug: string,
  playerId: string,
): Promise<{ path: string; token: string; sourceToken: string } | { error: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: player } = await supabase.from("players").select("id").eq("id", playerId).eq("league_id", league.id).maybeSingle();
  if (!player) return { error: "Player not found." };

  const path = `${league.id}/${playerId}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  // Two uploads: the circle photo, and the original it was cut from (for re-cropping)
  const storage = createAdminClient().storage.from(PHOTO_BUCKET);
  const [{ data, error }, { data: src, error: srcError }] = await Promise.all([
    storage.createSignedUploadUrl(path),
    storage.createSignedUploadUrl(sourcePath(path)),
  ]);
  if (error || !data || srcError || !src) return { error: "Couldn't start the upload." };
  return { path, token: data.token, sourceToken: src.token };
}

/**
 * Points the player at an uploaded photo (or removes it with null), deleting the old
 * files. `crop` is the square cut from the original; `keepSource` re-uses the previous
 * original (re-cropping) instead of a newly uploaded one.
 */
export async function setPlayerPhoto(
  slug: string,
  playerId: string,
  path: string | null,
  crop: { x: number; y: number; size: number } | null = null,
  keepSource = false,
): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);
  if (path && !path.startsWith(`${league.id}/${playerId}-`)) return { error: "Invalid photo." };

  const { data: player } = await supabase
    .from("players")
    .select("photo_path, first_name, last_name")
    .eq("id", playerId)
    .eq("league_id", league.id)
    .single<Player>();
  const storage = createAdminClient().storage.from(PHOTO_BUCKET);
  if (path && keepSource && player?.photo_path) {
    const { error: copyError } = await storage.copy(sourcePath(player.photo_path), sourcePath(path));
    if (copyError) crop = null; // no original to keep: the new photo becomes the original
  }
  const cleanCrop = crop && [crop.x, crop.y, crop.size].every((n) => Number.isFinite(n)) ? crop : null;
  let { error } = await supabase
    .from("players")
    .update({ photo_path: path, photo_crop: path ? cleanCrop : null })
    .eq("id", playerId)
    .eq("league_id", league.id);
  // Before the photo_crop column exists (migration not pushed yet): save the photo without it
  if (error?.code === "PGRST204") {
    ({ error } = await supabase.from("players").update({ photo_path: path }).eq("id", playerId).eq("league_id", league.id));
  }
  if (error) return { error: "Couldn't save the photo." };
  if (player?.photo_path && player.photo_path !== path) {
    await storage.remove([player.photo_path, sourcePath(player.photo_path)]);
  }
  if (player) {
    await logAdminAction(league, user, "player_photo", {
      detail: { name: fullName(player.first_name, player.last_name), player_id: playerId, removed: !path },
      dedupeMinutes: 10,
    });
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
  const taken = await contactTaken(admin, playerId, em.email, String(formData.get("phone") ?? "").trim() || null);
  if (taken) return { error: taken };
  const before = await playerState(admin, playerId, fields);

  const { error } = await supabase
    .from("players")
    .update({ first_name: first, last_name: String(formData.get("last_name") ?? "").trim(), slug: newSlug, field_values: fv.values })
    .eq("id", playerId)
    .eq("league_id", league.id);
  if (error) return { error: error.code === "23505" ? `Another player already uses the slug "${newSlug}".` : "Couldn't save." };

  const { error: contactError } = await supabase
    .from("player_contacts")
    .upsert({ player_id: playerId, email: em.email, phone: String(formData.get("phone") ?? "").trim() || null });
  if (contactError) {
    // One email and phone per player in a league
    return {
      error:
        contactError.code === "P0001"
          ? `Saved, but not the contact info: ${contactError.message}`
          : "Saved, but couldn't save the contact info.",
    };
  }

  const last = String(formData.get("last_name") ?? "").trim();
  const phoneNow = String(formData.get("phone") ?? "").trim() || null;
  const changes = before ? diffSettings(before, stateOf(first, last, em.email, phoneNow, fv.values, fields, newSlug)) : [];
  if (changes.length) {
    await logAdminAction(league, admin.user, "player_edited", { detail: { name: fullName(first, last), player_id: playerId }, changes });
  }
  redirect(`/${league.slug}/admin/players/${playerId}`);
}

/**
 * Merges the duplicate (by slug) into the kept player: all seasons, picks and
 * history move over, blank info is filled in, and the duplicate is deleted.
 */
export async function mergePlayers(slug: string, keepId: string, dupeSlug: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);
  // Both values go into a PostgREST filter: only allow plain ids and slugs
  if (!/^[0-9a-f-]{36}$/.test(keepId) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(dupeSlug)) return { error: "Invalid player." };
  const { data: pair } = await supabase
    .from("players")
    .select("id, slug, is_active, first_name, last_name")
    .eq("league_id", league.id)
    .or(`id.eq.${keepId},slug.eq.${dupeSlug}`)
    .returns<Pick<Player, "id" | "slug" | "is_active" | "first_name" | "last_name">[]>();
  const keep = pair?.find((p) => p.id === keepId);
  const dupe = pair?.find((p) => p.slug === dupeSlug && p.id !== keepId);
  if (!keep || !dupe) return { error: "Pick another player from this league." };

  const db = createAdminClient();
  const { data: orphanPhoto, error } = await db.rpc("merge_players_with_links", { p_keep: keep.id, p_dupe: dupe.id });
  if (error) return { error: error.code === "P0001" ? error.message : "The merge failed; nothing was changed." };
  if (orphanPhoto) await db.storage.from(PHOTO_BUCKET).remove([orphanPhoto as string, sourcePath(orphanPhoto as string)]);
  // Either one active (e.g. an imported placeholder merged into a current player): stays active
  if (dupe.is_active && !keep.is_active) await db.from("players").update({ is_active: true }).eq("id", keep.id);
  await logAdminAction(league, user, "players_merged", {
    detail: { name: fullName(keep.first_name, keep.last_name), merged: fullName(dupe.first_name, dupe.last_name), player_id: keep.id },
  });
  return {};
}

/** "Not the same person": Merge & fix stops suggesting this pair. */
export async function dismissDuplicate(slug: string, idA: string, idB: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const { data: pair } = await supabase.from("players").select("id").eq("league_id", league.id).in("id", [idA, idB]);
  if (pair?.length !== 2) return { error: "Player not found." };
  const [a, b] = [idA, idB].sort();
  const { error } = await createAdminClient()
    .from("player_merge_dismissals")
    .upsert({ league_id: league.id, player_a: a, player_b: b }, { ignoreDuplicates: true });
  return error ? { error: "Couldn't save that." } : {};
}

/**
 * Marks players active or inactive (only active players can be checked into a
 * season). Players on a season that isn't archived yet stay active; those are
 * left alone and returned in `blocked`. Unarchiving never changes anyone.
 */
export async function setPlayersActive(
  slug: string,
  ids: string[],
  active: boolean,
): Promise<{ error?: string; changed?: string[]; blocked?: { name: string; season: string }[] }> {
  const { league, supabase, user } = await requireLeagueAdmin(slug);
  if (!ids.length) return { changed: [] };
  if (!ids.every((id) => /^[0-9a-f-]{36}$/.test(id))) return { error: "Invalid player." };

  let blocked: { id: string; name: string; season: string }[] = [];
  if (!active) {
    const db = createAdminClient();
    const { data: seasons } = await db
      .from("seasons")
      .select("id, name")
      .eq("league_id", league.id)
      .is("archived_at", null)
      .eq("is_historical", false)
      .returns<{ id: string; name: string }[]>();
    const seasonName = new Map((seasons ?? []).map((s) => [s.id, s.name]));
    if (seasonName.size) {
      const seasonIds = [...seasonName.keys()];
      const [{ data: onRoster }, { data: captains }, { data: players }] = await Promise.all([
        db
          .from("season_players")
          .select("player_id, season_id")
          .in("season_id", seasonIds)
          .in("player_id", ids)
          .returns<{ player_id: string; season_id: string }[]>(),
        db
          .from("teams")
          .select("captain_player_id, season_id")
          .in("season_id", seasonIds)
          .in("captain_player_id", ids)
          .returns<{ captain_player_id: string; season_id: string }[]>(),
        db
          .from("players")
          .select("id, first_name, last_name")
          .in("id", ids)
          .returns<{ id: string; first_name: string; last_name: string }[]>(),
      ]);
      const nameOf = new Map((players ?? []).map((p) => [p.id, `${p.first_name} ${p.last_name}`.trim()]));
      const busy = new Map<string, string>();
      for (const r of onRoster ?? []) busy.set(r.player_id, seasonName.get(r.season_id)!);
      for (const t of captains ?? []) busy.set(t.captain_player_id, seasonName.get(t.season_id)!);
      blocked = [...busy].map(([id, season]) => ({ id, name: nameOf.get(id) ?? "A player", season }));
    }
  }
  const blockedIds = new Set(blocked.map((b) => b.id));
  const changed = ids.filter((id) => !blockedIds.has(id));
  if (changed.length) {
    const { data: done, error } = await supabase
      .from("players")
      .update({ is_active: active })
      .eq("league_id", league.id)
      .in("id", changed)
      .select("first_name, last_name")
      .returns<{ first_name: string; last_name: string }[]>();
    if (error) return { error: "Couldn't update them." };
    await logAdminAction(league, user, "players_active", {
      detail: { active, count: changed.length, names: (done ?? []).map((p) => fullName(p.first_name, p.last_name)).slice(0, 50) },
    });
    refresh();
  }
  return { changed, blocked: blocked.map(({ name, season }) => ({ name, season })) };
}
