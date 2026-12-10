import { parseCsv, toCsv } from "./csv";
import { slugify, uniqueSlug } from "./draft/util";
import { findNameMatches, type NameMatch, type NamedPlayer } from "./name-match";
import type { CustomField } from "./types";

export type FieldValues = Record<string, string | number>;

export interface ImportedPlayer {
  slug: string;
  isNew: boolean;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  /** Only the fields with a value in the file (blank cells leave existing values alone). */
  field_values: FieldValues;
  line: number;
  /** For new rows: existing players with a similar name (ask before creating). */
  possibleMatches: NameMatch[];
}

export interface ImportResult {
  players: ImportedPlayer[];
  errors: string[];
  warnings: string[];
}

const BUILT_IN: Record<string, keyof ImportedPlayer> = {
  slug: "slug",
  id: "slug",
  "first name": "first_name",
  first: "first_name",
  firstname: "first_name",
  "last name": "last_name",
  last: "last_name",
  lastname: "last_name",
  surname: "last_name",
  email: "email",
  "email address": "email",
  phone: "phone",
  "phone number": "phone",
  mobile: "phone",
  cell: "phone",
};

const norm = (s: string) => s.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

/**
 * Reads a players CSV. Rows match existing players by slug; rows without a slug
 * are new players and get a slug made from their name. Blank cells never
 * overwrite existing data, so a file with only some columns is a partial update.
 *
 * `sameAs` maps a line number to an existing slug when the admin has said a
 * row with a similar name is the same person (from the import preview).
 */
export function readPlayersCsv(
  text: string,
  fields: CustomField[],
  existingPlayers: NamedPlayer[],
  sameAs: Record<number, string> = {},
): ImportResult {
  const existingSlugs = existingPlayers.map((p) => p.slug);
  const rows = parseCsv(text);
  const errors: string[] = [];
  const warnings: string[] = [];
  if (rows.length < 2) return { players: [], errors: ["The file has no player rows under the header."], warnings };

  const fieldsByName = new Map(fields.map((f) => [norm(f.name), f]));
  const header = rows[0];
  const columns = header.map((h) => {
    const key = norm(h);
    if (BUILT_IN[key]) return { kind: "builtin" as const, key: BUILT_IN[key] };
    const field = fieldsByName.get(key);
    if (field) return { kind: "field" as const, field };
    if (key) warnings.push(`Column "${h.trim()}" doesn't match a player field, so it was skipped.`);
    return { kind: "skip" as const };
  });

  const hasName = columns.some((c) => c.kind === "builtin" && c.key === "first_name");
  const hasSlug = columns.some((c) => c.kind === "builtin" && c.key === "slug");
  if (!hasName && !hasSlug) errors.push('The header needs a "first name" column (or a "slug" column to update existing players).');

  const existing = new Set(existingSlugs.map((s) => s.toLowerCase()));
  const taken = new Set(existing);
  const seen = new Set<string>();
  const players: ImportedPlayer[] = [];

  rows.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const player: ImportedPlayer = { slug: "", isNew: false, field_values: {}, line, possibleMatches: [] };

    columns.forEach((col, c) => {
      const value = (cells[c] ?? "").trim();
      if (!value || col.kind === "skip") return;
      if (col.kind === "builtin") {
        (player[col.key] as string) = value;
        return;
      }
      const { field } = col;
      if (field.type === "number") {
        const n = Number(value);
        if (Number.isFinite(n)) player.field_values[field.id] = n;
        else errors.push(`Line ${line}: ${field.name} should be a number, got "${value}".`);
      } else if (field.type === "choice") {
        const match = field.options.find((o) => o.toLowerCase() === value.toLowerCase());
        if (match) player.field_values[field.id] = match;
        else errors.push(`Line ${line}: ${field.name} must be one of ${field.options.join(", ")}; got "${value}".`);
      } else {
        player.field_values[field.id] = value;
      }
    });

    if (player.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(player.email)) {
      errors.push(`Line ${line}: "${player.email}" doesn't look like an email address.`);
    }

    if (player.slug) {
      player.slug = slugify(player.slug);
      player.isNew = !existing.has(player.slug);
      if (player.isNew && !player.first_name) {
        errors.push(`Line ${line}: no player has the slug "${player.slug}", and there's no first name to add them as new.`);
      }
    } else if (player.first_name && sameAs[line] && existing.has(sameAs[line])) {
      // Admin confirmed this row is an existing player with a different spelling
      player.slug = sameAs[line];
      player.isNew = false;
    } else if (player.first_name) {
      player.slug = uniqueSlug(slugify(player.first_name, player.last_name ?? ""), taken);
      player.isNew = true;
      if (!(line in sameAs)) player.possibleMatches = findNameMatches(player.first_name, player.last_name ?? "", existingPlayers);
    } else {
      errors.push(`Line ${line}: needs a first name or a slug.`);
      return;
    }

    if (seen.has(player.slug)) {
      errors.push(
        sameAs[line]
          ? `Line ${line}: another row is already updating ${player.slug}.`
          : `Line ${line}: "${player.slug}" appears more than once in the file.`,
      );
      return;
    }
    seen.add(player.slug);
    taken.add(player.slug);
    players.push(player);
  });

  return { players, errors, warnings };
}

/** Example CSV for the league's fields, with two sample players. */
export function exampleCsv(fields: CustomField[]): string {
  const header = ["slug", "first name", "last name", "email", "phone", ...fields.map((f) => f.name)];
  const sample = (i: number) => (f: CustomField) =>
    f.type === "number" ? String(70 + i) : f.type === "choice" ? (f.options[i % f.options.length] ?? "") : i ? "Lefty" : "Righty";
  return toCsv([
    header,
    ["", "Alex", "Rivera", "alex@example.com", "555-010-0001", ...fields.map(sample(0))],
    ["", "Sam", "Chen", "sam@example.com", "555-010-0002", ...fields.map(sample(1))],
  ]);
}

export interface ExportPlayer {
  slug: string;
  first_name: string;
  last_name: string;
  field_values: FieldValues;
  email?: string | null;
  phone?: string | null;
}

/** Current players as CSV; edit it and import it back to bulk update. */
export function playersCsv(players: ExportPlayer[], fields: CustomField[]): string {
  return toCsv([
    ["slug", "first name", "last name", "email", "phone", ...fields.map((f) => f.name)],
    ...players.map((p) => [
      p.slug,
      p.first_name,
      p.last_name,
      p.email ?? "",
      p.phone ?? "",
      ...fields.map((f) => p.field_values[f.id] ?? ""),
    ]),
  ]);
}
