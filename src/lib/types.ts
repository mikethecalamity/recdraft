// Row shapes for the tables the app reads. Mirrors supabase/migrations.

export type DraftFormat = "snake" | "linear";
export type CountMode = "exact" | "at_least";
export type OrderMode = "shuffle" | "fixed";
export type FieldType = "number" | "text" | "choice";
export type AdminRole = "owner" | "admin";

/** Settings shared by leagues (defaults) and seasons (overrides). */
export interface DraftSettingsRow {
  rounds: number;
  format: DraftFormat;
  reverse_final_round: boolean;
  captain_on_team: boolean;
  count_mode: CountMode;
  order_mode: OrderMode;
  positions_enabled: boolean;
}

export interface League extends DraftSettingsRow {
  id: string;
  slug: string;
  name: string;
  homepage_url: string | null;
  created_at: string;
}

export interface Position {
  id: string;
  league_id: string;
  name: string;
  color: string;
  roster_count: number;
  sort_order: number;
}

export interface CustomField {
  id: string;
  league_id: string;
  name: string;
  type: FieldType;
  options: string[];
  sort_order: number;
}

/** What the result of a form's server action looks like. */
export type FormState = { error?: string; message?: string } | undefined;

export interface Player {
  id: string;
  league_id: string;
  slug: string;
  first_name: string;
  last_name: string;
  photo_path: string | null;
  /** { [custom_field_id]: number | string } */
  field_values: Record<string, string | number>;
  created_at: string;
}

export interface PlayerContact {
  player_id: string;
  phone: string | null;
  email: string | null;
}

export type PlayerWithContact = Player & { player_contacts: PlayerContact | null };
