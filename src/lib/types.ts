// Row shapes for the tables the app reads. Mirrors supabase/migrations.

import type { TradeApproval } from "./trade-approval";

export type DraftFormat = "snake" | "linear";
export type CountMode = "exact" | "at_least";
export type OrderMode = "shuffle" | "fixed";
export type FieldType = "number" | "text" | "choice";
export type AdminRole = "owner" | "admin";

/** Settings shared by leagues (defaults) and seasons (overrides). */
export interface DraftSettingsRow {
  team_count: number;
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
  /** Player photos on draft boards (off: initials only). Missing before its migration runs. */
  show_photos?: boolean;
  /** After lock, captains see every player's contact info on the board (false: only their own team's). Missing before its migration runs. */
  captains_see_all_contacts?: boolean;
  /** Contact info needed (League settings → Contact info); phone on, email off by default */
  require_player_phone?: boolean;
  require_player_email?: boolean;
  require_captain_phone?: boolean;
  require_captain_email?: boolean;
  /** Which contact info captains see: phone, email or both (both when unset) */
  captains_see_contact?: "phone" | "email" | "both";
  /** Full last names on public pages (false: "Bob R." for anyone who isn't an admin or captain). Missing before its migration runs. */
  public_last_names?: boolean;
  /** When (and by whom) the league's creator confirmed people texted through RecDraft agreed to it. Missing before its migration runs. */
  sms_consent_at?: string | null;
  sms_consent_by?: string | null;
  /** Sort people by "first" (default) or "last" name everywhere. Missing before its migration runs. */
  name_sort?: string;
  /** Default for new seasons: who has to OK a trade. Missing before its migration runs. */
  trade_approval?: TradeApproval;
  /** League logo in the photos bucket */
  logo_path: string | null;
  /** Only its admins and site admins can see it (not found for anyone else) */
  is_private: boolean;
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
  /** Offered as a sort on the board's Players tab (value shown under each name). Missing before its migration runs. */
  sortable?: boolean;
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
  /** The square cut from the original (kept at sourcePath(photo_path)), for re-cropping. */
  photo_crop: { x: number; y: number; size: number } | null;
  /** { [custom_field_id]: number | string } */
  field_values: Record<string, string | number>;
  /** Only active players can be checked into a new season */
  is_active: boolean;
  created_at: string;
}

export interface PlayerContact {
  player_id: string;
  phone: string | null;
  email: string | null;
}

export type PlayerWithContact = Player & { player_contacts: PlayerContact | null };

export type SeasonStatus = "setup" | "drafting" | "complete" | "locked";

export interface Season extends DraftSettingsRow {
  id: string;
  league_id: string;
  slug: string;
  name: string;
  is_historical: boolean;
  status: SeasonStatus;
  starts_on: string | null;
  ends_on: string | null;
  link_url: string | null;
  archived_at: string | null;
  /** The team that won the season (locked seasons only). Missing before its migration runs. */
  champion_team_id?: string | null;
  /** Pick timer length (30, 60, 90, 120, 180 or 300) */
  pick_seconds: number;
  /** Running timer: when the current pick's time is up */
  /** Picks paused by an admin with no pick timer running (captains wait) */
  picks_paused?: boolean;
  clock_deadline: string | null;
  /** Paused timer: time left */
  clock_paused_ms: number | null;
  /** A drafted player's package-deal partners waiting for an admin to place them (the draft is paused) */
  pending_deal: PendingDeal | null;
  /** Logo behind the draft board (starts as the league's logo) */
  logo_path: string | null;
  /** Only league admins can see it (new seasons start private; made public before captains get links) */
  is_private: boolean;
  /** Shows its own sponsors instead of the league's (kept in step with sponsors_mode = "own") */
  own_sponsors: boolean;
  /** none: no sponsors · league: the league's sponsors · add: the league's, then the season's · own: only the season's. Missing before its migration runs. */
  sponsors_mode?: SponsorsMode;
  /** The official mock draft, when an admin promoted someone's own mock. Missing before its migration runs. */
  official_mock_id?: string | null;
  /** Who has to OK a trade (captain: the other captain only). Missing before its migration runs. */
  trade_approval?: TradeApproval;
  /** Unarchived by hand: don't auto-archive when the end month passes */
  keep_active: boolean;
  draft_started_at: string | null;
  locked_at: string | null;
  created_at: string;
}

export interface Team {
  id: string;
  season_id: string;
  /** Header color on the printed rosters (Captains page) */
  color?: string | null;
  /** Shown name: the custom name, or "Team <captain's first name>" */
  name: string;
  /** False when no name was set and `name` is the default */
  custom_name: boolean;
  captain_player_id: string;
  captain_round: number | null;
  draft_slot: number | null;
  /** Allowed picks in the draft order (null ends = no limit). Missing before its migration runs. */
  pick_min?: number | null;
  pick_max?: number | null;
}

export interface PackageDealRow {
  team_id: string;
  player_id: string;
  /** Null until picked (a player paired with others who became a captain brings them in without one) */
  round: number | null;
}

export interface SeasonPlayerRow {
  season_id: string;
  player_id: string;
  position_id: string | null;
  /** Name as written in an imported season's file, when it differs from the player's name */
  display_name?: string | null;
}

export interface PickRow {
  id: string;
  season_id: string;
  team_id: string;
  current_team_id: string;
  round: number;
  overall: number;
  player_id: string;
  is_locked: boolean;
  /** Package-deal partner placed by an admin: the overall number of the pick that brought them */
  deal_of: number | null;
}

export interface PendingDeal {
  team_id: string;
  /** The pick that brought them */
  player_id: string;
  overall: number;
  partner_ids: string[];
  /** The timer before the pause, to put back afterwards */
  clock: "running" | "paused" | "off";
}

export type SponsorsMode = "none" | "league" | "add" | "own";
