// A small model of how picks get saved, checked in every order of steps (bounded, breadth-first).
// Each step below is one trip to the database in the real code, so the model can interleave them the way
// concurrent requests can. All draft rules come from the real engine (src/lib/draft); only the database
// writes are modeled here. See .claude/skills/pick-saving/SKILL.md for what maps to what.
import {
  buildPickOrder,
  currentSlot,
  dealGroup,
  forcedPicks,
  initialLockedPicks,
  lastUndoablePick,
  openRounds,
  stalePick,
  validatePick,
  type Pick,
  type SeasonSetup,
} from "../../src/lib/draft";

/** A row of the picks table */
export type Row = { overall: number; round: number; team: string; player: string; dealOf: number | null; locked: boolean };
/** seasons.pending_deal */
export type Pending = { team: string; player: string; overall: number; partners: string[] };
/** The database: picks, teams.draft_slot and the season row's draft fields */
export type Db = { slots: Record<string, number>; picks: Row[]; pending: Pending | null; status: "drafting" | "complete"; paused: boolean };

export type OpKind = "pick" | "undo" | "placeDeal" | "reshuffle" | "pause";
type Local = Record<string, unknown>;
type Running = { kind: OpKind; pc: number; local: Local };
export type Actor = { name: string; role: "captain" | "admin"; team: string | null; kinds: OpKind[]; budget: number; op: Running | null };
type State = { db: Db; actors: Actor[] };

/** Deliberately broken variants, to show each property can fail */
export type Mutation = "noUniqueConstraint" | "noStaleGuard" | "noPendingCheck" | "noBoardCheck";

/** What a step did, for the properties that are about the moment of a save */
type Commit = { row: Row; saw: number | null; before: Db };
type StepResult = { db: Db; local: Local; done: boolean; label: string; commit?: Commit };

// ---------------------------------------------------------------- the season
// 2 teams x 4 rounds, snake, captains play in round 1, exact counts, no positions.
// x and y are a regular-player package deal, so drafting one of them can pause the draft for the admin.
export const PLAYERS = ["a", "b", "c", "d", "x", "y"];
/** Who a screen can tap (to keep the search small): two regular players and one package-deal player */
export const TAPPABLE = ["b", "c", "x"];

export function setupFor(slots: Record<string, number>): SeasonSetup {
  return {
    settings: {
      teamCount: 2,
      rounds: 4,
      format: "snake",
      reverseFinalRound: false,
      captainOnTeam: true,
      countMode: "exact",
      positionsEnabled: false,
    },
    teams: [
      { id: "t1", captainPlayerId: "c1", captainRound: 1, draftSlot: slots.t1, packageDeals: [] },
      { id: "t2", captainPlayerId: "c2", captainRound: 1, draftSlot: slots.t2, packageDeals: [] },
    ],
    playerIds: ["c1", "c2", ...PLAYERS],
    playerPositions: {},
    positionLimits: {},
    links: [["x", "y"]],
  };
}

const orderOf = (slots: Record<string, number>) => buildPickOrder(setupFor(slots));
const asPicks = (rows: Row[]): Pick[] =>
  rows.map((r) => ({ overall: r.overall, round: r.round, teamId: r.team, playerId: r.player, dealOf: r.dealOf }));

/** startDraft: the start_draft RPC's locked picks for this order */
function lockedRows(slots: Record<string, number>): Row[] {
  return initialLockedPicks(orderOf(slots)).map((p) => ({ ...rowOf(p), locked: true }));
}
const rowOf = (p: Pick, dealOf: number | null = null): Row => ({
  overall: p.overall,
  round: p.round,
  team: p.teamId,
  player: p.playerId,
  dealOf,
  locked: false,
});

export function freshDb(): Db {
  const slots = { t1: 1, t2: 2 };
  return { slots, picks: lockedRows(slots), pending: null, status: "drafting", paused: false };
}

/** Inserts rows in one statement: all or nothing, like Postgres with unique (season_id, overall) and (season_id, player_id) */
function insert(db: Db, rows: Row[], mutations: Set<Mutation>): Db | null {
  if (!mutations.has("noUniqueConstraint")) {
    const overalls = new Set(db.picks.map((r) => r.overall));
    const players = new Set(db.picks.map((r) => r.player));
    for (const r of rows) {
      if (overalls.has(r.overall) || players.has(r.player)) return null;
      overalls.add(r.overall);
      players.add(r.player);
    }
  }
  return { ...db, picks: [...db.picks, ...rows].sort((p, q) => p.overall - q.overall) };
}

// ---------------------------------------------------------------- operations, one step per database trip
type Step = (db: Db, actor: Actor, local: Local, m: Set<Mutation>) => StepResult[];

/** loadForPick, first trip: the seasons row (status, pending_deal, and `paused` = picks_paused or a paused clock) */
const readSeason: Step = (db, _a, local) => [
  {
    db,
    local: { ...local, season: { status: db.status, pending: db.pending, paused: db.paused } },
    done: false,
    label: "reads the season",
  },
];
/**
 * loadForPick, then loadSeasonData: picks and teams (with their draft slots) are separate queries sent side by
 * side (Promise.all), so the database can answer them in either order with other writes in between.
 */
const readFirst: Step = (db, _a, local) => [
  { db, local: { ...local, picks: db.picks }, done: false, label: "reads picks" },
  { db, local: { ...local, slots: db.slots }, done: false, label: "reads teams" },
];
const readSecond: Step = (db, _a, local) => [
  "picks" in local
    ? { db, local: { ...local, slots: db.slots }, done: false, label: "reads teams" }
    : { db, local: { ...local, picks: db.picks }, done: false, label: "reads picks" },
];
const stop = (db: Db, local: Local, label: string): StepResult[] => [{ db, local, done: true, label }];

/**
 * lock_board (migration 20261220110000_picks_check_board): under the season row lock, the save goes ahead only if the
 * status, waiting deal, picks (overall and player) and draft slots are what this request read.
 */
function boardAsRead(db: Db, local: Local, m: Set<Mutation>): boolean {
  if (m.has("noBoardCheck")) return true;
  const season = local.season as { status: string; pending: Pending | null };
  const read = local.picks as Row[];
  const slots = local.slots as Record<string, number>;
  const same = (a: Row[], b: Row[]) => a.length === b.length && a.every((r, i) => r.overall === b[i].overall && r.player === b[i].player);
  return (
    db.status === season.status &&
    (db.pending?.overall ?? null) === (season.pending?.overall ?? null) &&
    same(db.picks, read) &&
    db.slots.t1 === slots.t1 &&
    db.slots.t2 === slots.t2
  );
}

const OPS: Record<OpKind, Step[]> = {
  /** makePick ([league]/[season]/actions.ts), with the screen's look first */
  pick: [
    // The screen: what's on the clock (sawOverall) and which player they tap
    (db, actor, local) => {
      const saw = currentSlot(orderOf(db.slots), asPicks(db.picks))?.overall ?? null;
      const drafted = new Set(db.picks.map((r) => r.player));
      return TAPPABLE.filter((p) => !drafted.has(p)).map((player) => ({
        db,
        local: { ...local, saw, player },
        done: false,
        label: `screen shows #${saw} on the clock; ${actor.name} taps ${player}`,
      }));
    },
    readSeason,
    readFirst,
    readSecond,
    // The checks, then record_picks in one transaction
    (db, actor, local, m) => {
      const season = local.season as { status: string; pending: Pending | null; paused: boolean };
      const picksRows = local.picks as Row[];
      const slots = local.slots as Record<string, number>;
      const saw = local.saw as number | null;
      const playerId = local.player as string;
      const setup = setupFor(slots);
      const order = buildPickOrder(setup);
      const picks = asPicks(picksRows);
      if (season.status !== "drafting") return stop(db, local, "refused: draft isn't running");
      const slot = currentSlot(order, picks);
      if (!m.has("noStaleGuard") && stalePick(saw, slot)) return stop(db, local, "refused: That pick was just made");
      if (!slot) return stop(db, local, "refused: draft complete");
      if (actor.role === "captain" && actor.team !== slot.teamId) return stop(db, local, "refused: not your turn");
      if (!m.has("noPendingCheck") && season.pending) return stop(db, local, "refused: waiting for package deal");
      if (actor.role === "captain" && season.paused) return stop(db, local, "refused: paused");
      if (!validatePick(setup, order, picks, slot.teamId, playerId).ok) return stop(db, local, "refused: invalid player");

      const main: Pick = { overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId };
      const drafted = new Set(picks.map((p) => p.playerId));
      const partners = dealGroup(setup, playerId).filter((id) => !drafted.has(id));
      let after = [...picks, main];
      let placed: Pick[] = [];
      let forced: Pick[] = [];
      let pending: Pending | null = null;
      const made = new Set(after.map((p) => p.overall));
      const rest = order.filter((s) => s.teamId === slot.teamId && s.lockedPlayerId == null && !made.has(s.overall));
      if (partners.length && partners.length === rest.length) {
        placed = partners.map((id, i) => ({ overall: rest[i].overall, round: rest[i].round, teamId: slot.teamId, playerId: id }));
        after = [...after, ...placed];
      } else if (partners.length) {
        pending = { team: slot.teamId, player: playerId, overall: slot.overall, partners };
      }
      let complete = false;
      if (!pending) {
        forced = forcedPicks(setup, order, after);
        after = [...after, ...forced];
        complete = !currentSlot(order, after);
      }
      const mainRow = rowOf(main);
      const rows = [mainRow, ...placed.map((p) => rowOf(p, slot.overall)), ...forced.map((p) => rowOf(p, slot.overall))];
      if (!boardAsRead(db, local, m)) return stop(db, local, "refused: That pick was just made (the board changed)");
      const saved = insert(db, rows, m);
      if (!saved) return stop(db, local, "refused: That pick was just made (unique constraint)");
      const next: Db = { ...saved, pending: pending ?? saved.pending, status: complete ? "complete" : saved.status };
      return [
        {
          db: next,
          local,
          done: true,
          label: `saves ${playerId} at #${slot.overall} for ${slot.teamId}${rows.length > 1 ? ` (+${rows.length - 1} more)` : ""}${pending ? ", package deal waits" : ""}`,
          commit: { row: mainRow, saw, before: db },
        },
      ];
    },
  ],

  /** undoLastPick: read, then the undo_pick RPC (board check, delete with partners, season change) in one transaction */
  undo: [
    readSeason,
    readFirst,
    readSecond,
    (db, _a, local, m) => {
      const season = local.season as { status: string; pending: Pending | null };
      if (season.status !== "drafting" && season.status !== "complete") return stop(db, local, "refused");
      const last = lastUndoablePick(orderOf(local.slots as Record<string, number>), asPicks(local.picks as Row[]));
      if (!last) return stop(db, local, "refused: nothing to undo");
      if (!boardAsRead(db, local, m)) return stop(db, local, "refused: the board changed");
      const picks = db.picks.filter((r) => r.overall !== last.overall && r.dealOf !== last.overall);
      const next: Db = season.pending
        ? { ...db, picks, pending: null }
        : season.status === "complete"
          ? { ...db, picks, status: "drafting" }
          : { ...db, picks };
      return stop(next, local, `undoes pick #${last.overall} (and its partners)`);
    },
  ],

  /** placeDealPartners: read, then record_picks (board check, partners, forced picks, clear pending_deal) in one transaction */
  placeDeal: [
    readSeason,
    readFirst,
    readSecond,
    (db, _a, local, m) => {
      const pending = (local.season as { pending: Pending | null }).pending;
      if (!pending) return stop(db, local, "refused: no package deal waiting");
      const slots = local.slots as Record<string, number>;
      const order = orderOf(slots);
      const picks = asPicks(local.picks as Row[]);
      // The admin picks rounds from the open ones; the model takes the first open rounds
      const open = openRounds(order, picks, pending.team);
      if (open.length < pending.partners.length) return stop(db, local, "refused: no open rounds");
      const placed = pending.partners.map((id, i) => {
        const slot = order.find((s) => s.teamId === pending.team && s.round === open[i])!;
        return { overall: slot.overall, round: slot.round, teamId: pending.team, playerId: id };
      });
      const after = [...picks, ...placed];
      const forced = forcedPicks(setupFor(slots), order, after);
      const complete = !currentSlot(order, [...after, ...forced]);
      if (!boardAsRead(db, local, m)) return stop(db, local, "refused: the board changed");
      const saved = insert(
        db,
        [...placed, ...forced].map((p) => rowOf(p, pending.overall)),
        m,
      );
      if (!saved) return stop(db, local, "refused: couldn't place them");
      return stop(
        { ...saved, pending: null, status: complete ? "complete" : saved.status },
        local,
        `places ${pending.partners.join(", ")} for ${pending.team} (deal of #${pending.overall}), draft carries on`,
      );
    },
  ],

  /**
   * startDraft before the first real pick: start_draft swaps the order, writes the locked and forced picks, and resets
   * the clock, pending_deal and picks_paused in one transaction (migration 20261221100000_start_draft_one_step).
   */
  reshuffle: [
    (db, _a, local) => {
      if (db.status === "drafting" && db.picks.some((r) => !r.locked)) return stop(db, local, "refused: picks have been made");
      if (db.status !== "drafting") return stop(db, local, "refused: already finished");
      const slots = { t1: db.slots.t2, t2: db.slots.t1 };
      const locked = lockedRows(slots);
      const forced = forcedPicks(setupFor(slots), orderOf(slots), asPicks(locked)).map((p) => rowOf(p));
      return stop(
        { ...db, slots, picks: [...locked, ...forced], pending: null, paused: false },
        local,
        `reshuffles: t1 picks #${slots.t1}, t2 picks #${slots.t2}`,
      );
    },
  ],

  /** pausePicks: one update */
  pause: [(db, _a, local) => stop({ ...db, paused: !db.paused }, local, db.paused ? "resumes picks" : "pauses picks")],
};

// ---------------------------------------------------------------- the properties
export type Property = "AtMostOnce" | "RightTeam" | "InTurn" | "OnlyTheSlotOnScreen" | "NotWhileDealWaits" | "NoOrphanDealPicks";

/** Checked on every state */
function stateViolations(db: Db): Property[] {
  const out: Property[] = [];
  const overalls = db.picks.map((r) => r.overall);
  const players = db.picks.map((r) => r.player);
  if (new Set(overalls).size !== overalls.length || new Set(players).size !== players.length) out.push("AtMostOnce");
  const order = orderOf(db.slots);
  if (db.picks.some((r) => order.find((s) => s.overall === r.overall)?.teamId !== r.team)) out.push("RightTeam");
  return out;
}

/** Checked at the moment a pick is saved */
function commitViolations(c: Commit, slots: Record<string, number>): Property[] {
  const out: Property[] = [];
  const filled = new Set(c.before.picks.map((r) => r.overall));
  const earlierOpen = orderOf(slots).some((s) => s.overall < c.row.overall && s.lockedPlayerId == null && !filled.has(s.overall));
  if (earlierOpen) out.push("InTurn");
  if (c.saw != null && c.saw !== c.row.overall) out.push("OnlyTheSlotOnScreen");
  if (c.before.pending) out.push("NotWhileDealWaits");
  return out;
}

/** Checked when nobody is mid-request (a request may pass through a moment that isn't finished yet) */
function restingViolations(db: Db): Property[] {
  const overalls = new Set(db.picks.map((r) => r.overall));
  return db.picks.some((r) => r.dealOf != null && !overalls.has(r.dealOf)) ? ["NoOrphanDealPicks"] : [];
}

// ---------------------------------------------------------------- the search
export type Scenario = { name: string; start: Db; actors: Actor[] };
export type Violation = { property: Property; steps: string[] };
/** truncated: the search hit its state limit, so a pass would only cover part of the orders */
export type Result = { states: number; truncated: boolean; violations: Violation[] };

const key = (s: State) => JSON.stringify(s);

/** Every order of every actor's steps, breadth-first, so each violation comes with its shortest path */
export function explore(scenario: Scenario, mutations: Mutation[] = [], limit = 2_000_000): Result {
  const m = new Set(mutations);
  const start: State = { db: scenario.start, actors: scenario.actors };
  const parent = new Map<string, { from: string | null; label: string }>([[key(start), { from: null, label: "start" }]]);
  const found = new Map<Property, string>();
  let frontier = [start];
  while (frontier.length && parent.size < limit) {
    const next: State[] = [];
    for (const state of frontier) {
      const k = key(state);
      for (const [i, actor] of state.actors.entries()) {
        const starts: Running[] = actor.op ? [actor.op] : actor.budget > 0 ? actor.kinds.map((kind) => ({ kind, pc: 0, local: {} })) : [];
        for (const op of starts) {
          for (const r of OPS[op.kind][op.pc](state.db, actor, op.local, m)) {
            const after: Actor = r.done
              ? { ...actor, op: null, budget: actor.op ? actor.budget : actor.budget - 1 }
              : { ...actor, op: { ...op, pc: op.pc + 1, local: r.local }, budget: actor.op ? actor.budget : actor.budget - 1 };
            const actors = state.actors.map((a, j) => (j === i ? after : a));
            const s: State = { db: r.db, actors };
            const sk = key(s);
            if (parent.has(sk)) continue;
            parent.set(sk, { from: k, label: `${actor.name}: ${r.label}` });
            const props = [
              ...stateViolations(s.db),
              ...(r.commit ? commitViolations(r.commit, r.commit.before.slots) : []),
              ...(actors.every((a) => !a.op) ? restingViolations(s.db) : []),
            ];
            for (const p of props) if (!found.has(p)) found.set(p, sk);
            next.push(s);
          }
        }
      }
    }
    frontier = next;
  }
  const path = (k: string) => {
    const steps: string[] = [];
    for (let at: string | null = k; at; at = parent.get(at)!.from) steps.unshift(parent.get(at)!.label);
    return steps.slice(1);
  };
  return {
    states: parent.size,
    truncated: frontier.length > 0,
    violations: [...found].map(([property, k]) => ({ property, steps: path(k) })),
  };
}

// ---------------------------------------------------------------- who's acting
export const captain = (team: string, budget = 1): Actor => ({
  name: `captain of ${team}`,
  role: "captain",
  team,
  kinds: ["pick"],
  budget,
  op: null,
});
export const admin = (name: string, kinds: OpKind[], budget: number): Actor => ({
  name,
  role: "admin",
  team: null,
  kinds,
  budget,
  op: null,
});

/** A draft some picks in, built with real makePick steps one after another (no overlap) */
export function after(picks: [string, string][]): Db {
  let db = freshDb();
  for (const [name, player] of picks) {
    const actor = admin(name, ["pick"], 1);
    let local: Local = {};
    // The screen's look, for any player (not only the tappable ones), then the request's own steps
    local = { saw: currentSlot(orderOf(db.slots), asPicks(db.picks))?.overall ?? null, player };
    for (const step of OPS.pick.slice(1)) {
      const [r] = step(db, actor, local, new Set());
      db = r.db;
      local = r.local;
    }
  }
  return db;
}
