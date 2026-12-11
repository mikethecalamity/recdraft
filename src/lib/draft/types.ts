// Pure draft-engine types. No database or framework code lives in src/lib/draft,
// so every rule here can be unit-tested and reused by server actions.

export type Id = string;

export interface DraftSettings {
  /** How many teams (captains) the season has */
  teamCount: number;
  rounds: number;
  format: "snake" | "linear";
  /** Flip the final round's direction (fixes "best 1st pick also gets best last pick"). */
  reverseFinalRound: boolean;
  /** Captain plays on (and fills a roster spot of) their own team. */
  captainOnTeam: boolean;
  /** exact: pool must equal teams × rounds. at_least: extras can go undrafted. */
  countMode: "exact" | "at_least";
  positionsEnabled: boolean;
}

export interface PackageDeal {
  playerId: Id;
  /** Null until an admin picks it (the draft can't start until then) */
  round: number | null;
}

export interface TeamSetup {
  id: Id;
  captainPlayerId: Id;
  /** Locked round for the captain; required when captainOnTeam. */
  captainRound: number | null;
  /** 1-based draft slot; null until the draft starts. */
  draftSlot: number | null;
  packageDeals: PackageDeal[];
}

export interface SeasonSetup {
  settings: DraftSettings;
  teams: TeamSetup[];
  /** Players checked into this season. */
  playerIds: Id[];
  /** This season's position per player (when positions are enabled). */
  playerPositions: Record<Id, Id | null>;
  /** Exact count of each position per roster; 0 or missing = any number (no quota). */
  positionLimits: Record<Id, number>;
  /**
   * Package deals between regular players (not captains). Drafting one brings the
   * rest of their group (chains count) to the same team.
   */
  links?: [Id, Id][];
}

/** One cell of the draft board. */
export interface Slot {
  overall: number;
  round: number;
  pickInRound: number;
  teamId: Id;
  /** Captain or package-deal partner filled in automatically. */
  lockedPlayerId: Id | null;
}

export interface Pick {
  overall: number;
  round: number;
  teamId: Id;
  playerId: Id;
  /** Placed by an admin because of a package deal: the overall number of the pick that brought them */
  dealOf?: number | null;
}

export type Result = { ok: true } | { ok: false; error: string };
