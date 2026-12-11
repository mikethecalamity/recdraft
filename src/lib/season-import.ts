import { parseCsv, toCsv } from "./csv";
import { findNameMatches, normalizeName, type NameMatch, type NamedPlayer } from "./name-match";

/**
 * Reads a past season's draft results:
 *   Pick, Team, Player, Position, Captain, Package deal
 * and works out the draft settings from them (teams, rounds, snake or linear,
 * reversed last round, positions per team, draft order, captain rounds).
 */

export interface ImportRow {
  line: number;
  pick: number;
  team: string;
  player: string;
  position: string;
  captain: boolean;
  /** Partner's name (any player in the file) */
  partner: string;
  round: number;
}

export interface InferredSettings {
  teamCount: number;
  rounds: number;
  format: "snake" | "linear";
  reverseFinalRound: boolean;
  captainOnTeam: boolean;
  positionsEnabled: boolean;
  /** Position name → players per team */
  positionCounts: Record<string, number>;
}

export interface SeasonImport {
  rows: ImportRow[];
  /** Team names in draft order (first pick first) */
  teams: string[];
  settings: InferredSettings | null;
  /** Package-deal pairs as player names */
  links: [string, string][];
  errors: string[];
  warnings: string[];
}

const HEADERS: Record<string, keyof Omit<ImportRow, "line" | "round">> = {
  pick: "pick",
  "pick #": "pick",
  "overall": "pick",
  "overall pick": "pick",
  team: "team",
  "team name": "team",
  player: "player",
  name: "player",
  "player name": "player",
  position: "position",
  pos: "position",
  captain: "captain",
  "package deal": "partner",
  package: "partner",
  partner: "partner",
};

/** Same person in the file: ignores capitals, accents and spacing (but keeps digits). */
export const nameKey = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const norm = (s: string) => s.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
const truthy = (s: string) => !!s.trim() && !/^(no|n|false|0|-)$/i.test(s.trim());

export function readSeasonCsv(text: string, leaguePositions: string[]): SeasonImport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const empty = (msg: string): SeasonImport => ({ rows: [], teams: [], settings: null, links: [], errors: [msg], warnings });

  const table = parseCsv(text);
  if (table.length < 2) return empty("The file has no picks under the header.");
  const cols = table[0].map((h) => HEADERS[norm(h)]);
  for (const need of ["pick", "team", "player"] as const) {
    if (!cols.includes(need)) return empty(`The header needs a "${need === "pick" ? "Pick" : need === "team" ? "Team" : "Player"}" column.`);
  }
  table[0].forEach((h, i) => {
    if (!cols[i] && h.trim()) warnings.push(`Column "${h.trim()}" isn't used.`);
  });

  // Rows
  const rows: ImportRow[] = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (key: string) => (cells[cols.indexOf(key as never)] ?? "").trim();
    const pick = Number(get("pick"));
    const row: ImportRow = {
      line,
      pick,
      team: get("team"),
      player: get("player").replace(/\s+/g, " "),
      position: get("position"),
      captain: cols.includes("captain") && truthy(get("captain")),
      partner: get("partner").replace(/\s+/g, " "),
      round: 0,
    };
    if (!Number.isInteger(pick) || pick < 1) errors.push(`Line ${line}: "${get("pick")}" isn't a pick number.`);
    else if (!row.team) errors.push(`Line ${line}: no team.`);
    else if (!row.player) errors.push(`Line ${line}: no player.`);
    else rows.push(row);
  });
  if (errors.length) return { rows, teams: [], settings: null, links: [], errors, warnings };

  // Picks must be 1..N with no gaps or repeats; players appear once
  rows.sort((a, b) => a.pick - b.pick);
  rows.forEach((r, i) => {
    if (r.pick !== i + 1) errors.push(rows.some((o) => o !== r && o.pick === r.pick) ? `Pick ${r.pick} appears more than once.` : `Pick ${i + 1} is missing.`);
  });
  const seenPlayers = new Map<string, ImportRow>();
  for (const r of rows) {
    const key = nameKey(r.player);
    const earlier = seenPlayers.get(key);
    if (earlier) errors.push(`${earlier.player} is listed twice (lines ${earlier.line} and ${r.line}).`);
    else seenPlayers.set(key, r);
  }
  if (errors.length) return { rows, teams: [], settings: null, links: [], errors: [...new Set(errors)], warnings };

  // Teams and rounds
  const teamNames = [...new Set(rows.map((r) => r.team))];
  const teamCount = teamNames.length;
  if (teamCount < 2) return { rows, teams: teamNames, settings: null, links: [], errors: ["The file needs at least 2 teams."], warnings };
  if (rows.length % teamCount !== 0) {
    errors.push(`${rows.length} picks can't be split evenly across ${teamCount} teams.`);
  }
  const rounds = Math.ceil(rows.length / teamCount);
  for (const t of teamNames) {
    const n = rows.filter((r) => r.team === t).length;
    if (n !== rounds) errors.push(`${t} has ${n} picks; every team should have ${rounds}.`);
  }
  rows.forEach((r) => (r.round = Math.ceil(r.pick / teamCount)));

  // Draft order from round 1; each later round must be that order or its reverse
  const roundOrder = (n: number) => rows.filter((r) => r.round === n).map((r) => r.team);
  const first = roundOrder(1);
  if (new Set(first).size !== teamCount) errors.push("Every team should pick exactly once in round 1.");
  const direction: ("forward" | "back")[] = [];
  for (let n = 1; n <= rounds; n++) {
    const order = roundOrder(n);
    if (order.join("\u0000") === first.join("\u0000")) direction.push("forward");
    else if (order.join("\u0000") === [...first].reverse().join("\u0000")) direction.push("back");
    else {
      errors.push(`Round ${n}'s order doesn't match round 1 (same or reversed), so it isn't a snake or linear draft.`);
      direction.push("forward");
    }
  }
  // Snake if round 2 reverses round 1. The last round is "reversed" when it goes
  // against the pattern (forward on odd rounds for snake, always forward for linear).
  const format: "snake" | "linear" = rounds >= 2 && direction[1] === "back" ? "snake" : "linear";
  const expected = (n: number) => (format === "linear" || n % 2 === 1 ? "forward" : "back");
  for (let n = 2; n < rounds; n++) {
    if (direction[n - 1] !== expected(n)) errors.push(`Round ${n} goes the wrong way for a ${format} draft.`);
  }
  const reverseFinalRound = rounds >= 2 && direction[rounds - 1] !== expected(rounds);

  // Captains: exactly one per team
  for (const t of teamNames) {
    const caps = rows.filter((r) => r.team === t && r.captain);
    if (caps.length === 0) errors.push(`${t} has no captain marked.`);
    if (caps.length > 1) errors.push(`${t} has ${caps.length} captains marked (${caps.map((c) => c.player).join(", ")}).`);
  }

  // Positions: must exist in the league, and every team needs the same counts
  const hasPositions = rows.some((r) => r.position);
  const positionCounts: Record<string, number> = {};
  if (hasPositions) {
    const known = new Map(leaguePositions.map((p) => [norm(p), p]));
    const unknown = new Set<string>();
    for (const r of rows) {
      if (!r.position) errors.push(`Line ${r.line}: ${r.player} has no position.`);
      else if (!known.has(norm(r.position))) unknown.add(r.position);
      else r.position = known.get(norm(r.position))!;
    }
    if (unknown.size) {
      errors.push(`Position${unknown.size > 1 ? "s" : ""} ${[...unknown].map((p) => `"${p}"`).join(", ")} ${unknown.size > 1 ? "aren't" : "isn't"} in League settings. Add ${unknown.size > 1 ? "them" : "it"} there first, or fix the file.`);
    }
    const perTeam = teamNames.map((t) => {
      const counts: Record<string, number> = {};
      for (const r of rows.filter((x) => x.team === t && x.position)) counts[r.position] = (counts[r.position] ?? 0) + 1;
      return { t, counts };
    });
    const describe = (c: Record<string, number>) =>
      Object.entries(c)
        .sort()
        .map(([p, n]) => `${n} ${p}`)
        .join(", ");
    const shapes = new Map<string, string[]>();
    for (const { t, counts } of perTeam) shapes.set(describe(counts), [...(shapes.get(describe(counts)) ?? []), t]);
    if (shapes.size > 1) {
      errors.push(
        `Teams don't have the same positions: ${[...shapes.entries()].map(([shape, ts]) => `${ts.join(", ")} (${shape})`).join("; ")}.`,
      );
    } else {
      Object.assign(positionCounts, perTeam[0]?.counts ?? {});
    }
  }

  // Package deals: partner must be someone else in this file
  const byName = new Map(rows.map((r) => [nameKey(r.player), r]));
  const pairs = new Map<string, [string, string]>();
  for (const r of rows.filter((x) => x.partner)) {
    const partner = byName.get(nameKey(r.partner));
    if (!partner) errors.push(`Line ${r.line}: package-deal partner "${r.partner}" isn't in this file.`);
    else if (partner === r) errors.push(`Line ${r.line}: ${r.player} can't be their own package deal.`);
    else {
      const key = [r.player, partner.player].sort().join("\u0000");
      pairs.set(key, [r.player, partner.player].sort() as [string, string]);
    }
  }
  const partnered = new Map<string, number>();
  for (const [a, b] of pairs.values()) for (const p of [a, b]) partnered.set(p, (partnered.get(p) ?? 0) + 1);
  for (const [p, n] of partnered) if (n > 1) errors.push(`${p} is in more than one package deal.`);

  return {
    rows,
    teams: first,
    settings: errors.length
      ? null
      : {
          teamCount,
          rounds,
          format,
          reverseFinalRound,
          captainOnTeam: true,
          positionsEnabled: hasPositions,
          positionCounts,
        },
    links: [...pairs.values()],
    errors: [...new Set(errors)],
    warnings,
  };
}

export interface NameResolution {
  /** Player name in the file */
  name: string;
  /** Existing player with the same name (linked automatically) */
  exact?: string;
  /** Similar names to ask about */
  matches: NameMatch[];
}

/**
 * Matches each name in the file to the league's players: identical names
 * (ignoring capitals and accents) link automatically; nicknames and typos
 * become "same person?" questions; anything else will be a new player.
 */
export function resolveNames(rows: ImportRow[], existing: NamedPlayer[]): NameResolution[] {
  const exact = new Map(existing.map((p) => [normalizeName(`${p.first_name} ${p.last_name}`), p.slug]));
  return rows.map((r) => {
    const hit = exact.get(normalizeName(r.player));
    if (hit) return { name: r.player, exact: hit, matches: [] };
    const [first, ...rest] = r.player.split(" ");
    return { name: r.player, matches: findNameMatches(first, rest.join(" "), existing) };
  });
}

/** "Caitlin Drewes" → first "Caitlin", last "Drewes"; "Cher" → "Cher", "". */
export function splitName(full: string): { first: string; last: string } {
  const [first, ...rest] = full.trim().split(/\s+/);
  return { first: first ?? "", last: rest.join(" ") };
}

export interface ExportPick {
  pick: number;
  team: string;
  player: string;
  position: string;
  captain: boolean;
  partner: string;
}

/** A season's draft in the same format the import reads. */
export function seasonCsv(picks: ExportPick[]): string {
  return toCsv([
    ["Pick", "Team", "Player", "Position", "Captain", "Package deal"],
    ...picks
      .sort((a, b) => a.pick - b.pick)
      .map((p) => [p.pick, p.team, p.player, p.position, p.captain ? "Captain" : "", p.partner]),
  ]);
}

const EXAMPLE_NAMES = [
  "Alex Rivera", "Jordan Lee", "Sam Patel", "Taylor Kim", "Casey Brooks", "Riley Chen", "Morgan Diaz", "Jamie Fox",
  "Drew Carter", "Avery Lopez", "Quinn Murphy", "Reese Walker", "Parker Hayes", "Rowan Price", "Skyler Grant", "Emerson Cole",
];

/**
 * A small, valid example draft (4 teams × 4 rounds, snake) for the import screen,
 * using the league's own position names so it imports as-is.
 */
export function exampleSeasonCsv(positionNames: string[]): string {
  const teams = ["Team Alex", "Team Jordan", "Team Sam", "Team Taylor"];
  const rounds = 4;
  const picks: ExportPick[] = [];
  let n = 0;
  for (let r = 1; r <= rounds; r++) {
    const order = r % 2 === 1 ? [0, 1, 2, 3] : [3, 2, 1, 0];
    for (const t of order) {
      n++;
      // Round 1 = the captains (one per team); every team gets the same positions
      const player = r === 1 ? EXAMPLE_NAMES[t] : EXAMPLE_NAMES[(r - 1) * 4 + t];
      picks.push({
        pick: n,
        team: teams[t],
        player,
        position: positionNames.length ? positionNames[(r - 1) % positionNames.length] : "",
        captain: r === 1,
        partner: "",
      });
    }
  }
  // A package deal: Team Alex's captain with their round-2 pick
  const captain = picks.find((p) => p.team === teams[0] && p.captain)!;
  const partner = picks.find((p) => p.team === teams[0] && !p.captain)!;
  captain.partner = partner.player;
  partner.partner = captain.player;
  return seasonCsv(picks);
}
