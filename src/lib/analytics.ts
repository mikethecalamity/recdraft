/**
 * League analytics from draft history: records, captain stats, rounds and league
 * trends. Pure (no database): the page loads the rows and passes them in.
 * Every list comes back best first with a score; the page shows the top few scores,
 * ties sharing a rank.
 */

export interface HistoryRow {
  playerId: string;
  seasonId: string;
  round: number | null;
  overall: number | null;
  positionId: string | null;
  teamName: string | null;
  isCaptain: boolean;
}

export interface TeamRow {
  seasonId: string;
  /** The name shown on the board (and stored in history) */
  name: string;
  captainId: string;
  draftSlot: number | null;
  champion: boolean;
}

export interface AnalyticsInput {
  /** Oldest first */
  seasons: { id: string; name: string }[];
  history: HistoryRow[];
  teams: TeamRow[];
  /** Package deals each season (either direction) */
  links?: { seasonId: string; a: string; b: string }[];
  playerName: (id: string) => string;
  positions: { id: string; name: string; color: string }[];
}

export interface Leader {
  name: string;
  value: string;
  detail?: string;
  /** Higher is better; equal scores share a rank */
  score: number;
  /** 🔗: mostly package deals */
  chain?: boolean;
}

const LIMIT = 100;
const best = <T>(rows: T[], score: (r: T) => number) =>
  rows
    .map((r) => ({ r, s: score(r) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, LIMIT);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Ranks with ties: 1, 2, 2, 4 */
export function rankTies(scores: number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length);
}

/** The entries whose score is among the `n` best distinct scores (ties all included) */
export function topDistinct<T extends { score: number }>(rows: T[], n: number): T[] {
  const cut = [...new Set(rows.map((r) => r.score))].sort((a, b) => b - a).slice(0, Math.max(1, n));
  const keep = new Set(cut);
  return rows.filter((r) => keep.has(r.score));
}

export function computeAnalytics(input: AnalyticsInput) {
  const { seasons, history, teams, playerName } = input;
  const seasonIndex = new Map(seasons.map((s, i) => [s.id, i]));
  const seasonName = new Map(seasons.map((s) => [s.id, s.name]));
  const rows = history.filter((h) => seasonIndex.has(h.seasonId));
  const teamOf = new Map(teams.map((t) => [`${t.seasonId}:${t.name}`, t]));
  const team = (h: HistoryRow) => (h.teamName ? teamOf.get(`${h.seasonId}:${h.teamName}`) : undefined);
  const picked = rows.filter((h) => !h.isCaptain && h.overall);
  const draftedSeasons = seasons.filter((s) => rows.some((h) => h.seasonId === s.id));
  const draftedIndex = new Map(draftedSeasons.map((s, i) => [s.id, i]));
  const linked = new Set((input.links ?? []).flatMap((l) => [`${l.seasonId}:${l.a}|${l.b}`, `${l.seasonId}:${l.b}|${l.a}`]));
  const isDeal = (seasonId: string, a: string, b: string) => linked.has(`${seasonId}:${a}|${b}`);

  const byPlayer = new Map<string, HistoryRow[]>();
  for (const h of rows) byPlayer.set(h.playerId, [...(byPlayer.get(h.playerId) ?? []), h]);
  const players = [...byPlayer.entries()].map(([id, hs]) => {
    const sorted = [...hs].sort((a, b) => seasonIndex.get(a.seasonId)! - seasonIndex.get(b.seasonId)!);
    return { id, name: playerName(id), rows: sorted, picks: sorted.filter((h) => !h.isCaptain && h.overall) };
  });
  type P = (typeof players)[number];

  // ---- Player records
  const seasonsOf = (p: P) => new Set(p.rows.map((h) => h.seasonId)).size;
  const mostSeasons: Leader[] = best(players, seasonsOf).map(({ r: p, s }) => ({ name: p.name, value: plural(s, "season"), score: s }));

  const titlesOf = (p: P) => p.rows.filter((h) => team(h)?.champion);
  const mostTitles: Leader[] = best(players, (p) => titlesOf(p).length).map(({ r: p, s }) => ({
    name: p.name,
    value: `${s} 👑`,
    detail: titlesOf(p)
      .map((h) => seasonName.get(h.seasonId))
      .join(", "),
    score: s,
  }));

  // Taken in about the same spot every time: smallest spread between their earliest and latest pick (3+ drafts)
  const consistent: Leader[] = players
    .filter((p) => p.picks.length >= 3)
    .map((p) => {
      const spots = p.picks.map((h) => h.overall!);
      const lo = Math.min(...spots);
      const hi = Math.max(...spots);
      return { p, lo, hi, range: hi - lo };
    })
    .sort((a, b) => a.range - b.range || b.p.picks.length - a.p.picks.length)
    .slice(0, LIMIT)
    .map(({ p, lo, hi, range }) => ({
      name: p.name,
      value: range === 0 ? `#${lo} every time` : `within ${plural(range, "pick")}`,
      detail: `${range === 0 ? "" : `#${lo}–#${hi}, `}${plural(p.picks.length, "draft")}`,
      // Smaller spread is better
      score: 1000 - range,
    }));

  const firstRounders: Leader[] = best(players, (p) => p.picks.filter((h) => h.round === 1).length).map(({ r: p, s }) => ({
    name: p.name,
    value: plural(s, "time"),
    score: s,
  }));
  const numberOnes: Leader[] = best(players, (p) => p.picks.filter((h) => h.overall === 1).length).map(({ r: p, s }) => ({
    name: p.name,
    value: plural(s, "time"),
    score: s,
  }));

  // Seasons in a row (in league order, counting only seasons that had a draft)
  const streakOf = (p: P) => {
    const idx = [...new Set(p.rows.map((h) => draftedIndex.get(h.seasonId)!))].sort((a, b) => a - b);
    let top = 0;
    let run = 0;
    idx.forEach((v, i) => {
      run = i > 0 && v === idx[i - 1] + 1 ? run + 1 : 1;
      top = Math.max(top, run);
    });
    return top;
  };
  const longestStreak: Leader[] = best(players, streakOf).map(({ r: p, s }) => ({
    name: p.name,
    value: `${plural(s, "season")} in a row`,
    score: s,
  }));
  const captainsOf = (p: P) =>
    new Set(
      p.rows
        .filter((h) => !h.isCaptain)
        .map((h) => team(h)?.captainId)
        .filter(Boolean),
    ).size;
  const mostCaptains: Leader[] = best(players, captainsOf).map(({ r: p, s }) => ({ name: p.name, value: plural(s, "captain"), score: s }));

  // Draft spot from one season they played to the next
  const moves = players.flatMap((p) =>
    p.picks.slice(1).map((h, i) => ({ name: p.name, change: p.picks[i].overall! - h.overall!, from: p.picks[i], to: h })),
  );
  const describe = (m: (typeof moves)[number]) =>
    `#${m.from.overall} (${seasonName.get(m.from.seasonId)}) → #${m.to.overall} (${seasonName.get(m.to.seasonId)})`;
  const risers: Leader[] = best(moves, (m) => m.change).map(({ r: m, s }) => ({
    name: m.name,
    value: `▲ ${s}`,
    detail: describe(m),
    score: s,
  }));
  const fallers: Leader[] = best(moves, (m) => -m.change).map(({ r: m, s }) => ({
    name: m.name,
    value: `▼ ${s}`,
    detail: describe(m),
    score: s,
  }));

  // ---- Captains
  const captains = new Map<string, TeamRow[]>();
  for (const t of teams.filter((t) => draftedIndex.has(t.seasonId))) captains.set(t.captainId, [...(captains.get(t.captainId) ?? []), t]);
  const captainList = [...captains.entries()].map(([id, ts]) => ({
    id,
    name: playerName(id),
    teams: ts,
    wins: ts.filter((t) => t.champion).length,
  }));
  const pct = (c: (typeof captainList)[number]) => Math.round((100 * c.wins) / c.teams.length);
  const mostCaptained: Leader[] = best(captainList, (c) => c.teams.length).map(({ r: c, s }) => ({
    name: c.name,
    value: plural(s, "time"),
    detail: c.wins ? `${c.wins} 👑 (${pct(c)}%)` : "no titles yet",
    score: s,
  }));
  const captainTitles: Leader[] = best(captainList, (c) => c.wins).map(({ r: c, s }) => ({
    name: c.name,
    value: `${s} 👑`,
    detail: `${pct(c)}% of ${plural(c.teams.length, "season")} as captain`,
    score: s,
  }));

  // The player each captain drafted (or was packaged with) most, twice or more
  const pairs = new Map<string, { n: number; deals: number }>();
  for (const h of picked) {
    const c = team(h)?.captainId;
    if (!c || c === h.playerId) continue;
    const cur = pairs.get(`${c}|${h.playerId}`) ?? { n: 0, deals: 0 };
    pairs.set(`${c}|${h.playerId}`, { n: cur.n + 1, deals: cur.deals + (isDeal(h.seasonId, c, h.playerId) ? 1 : 0) });
  }
  const favorites: Leader[] = best([...pairs.entries()], ([, v]) => (v.n >= 2 ? v.n : 0)).map(({ r: [key, v], s }) => {
    const [c, p] = key.split("|");
    return {
      name: `${playerName(c)} → ${playerName(p)}`,
      value: plural(s, "time"),
      detail: v.deals ? `${v.deals} as a package deal` : undefined,
      chain: v.deals * 2 > v.n,
      score: s,
    };
  });

  // Which draft slot the champion picked from
  const slotWins = new Map<number, number>();
  for (const t of teams)
    if (t.champion && t.draftSlot && draftedIndex.has(t.seasonId)) slotWins.set(t.draftSlot, (slotWins.get(t.draftSlot) ?? 0) + 1);
  const winningSlots: Leader[] = [...slotWins.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([slot, n]) => ({ name: `Pick #${slot} in round 1`, value: `${n} 👑`, score: n }));

  // ---- Rounds: who goes in each round most often, and which position
  const roundCount = Math.max(0, ...picked.map((h) => h.round ?? 0));
  const positionName = new Map(input.positions.map((p) => [p.id, p]));
  const rounds = Array.from({ length: roundCount }, (_, i) => i + 1).map((round) => {
    const inRound = picked.filter((h) => h.round === round);
    const count = new Map<string, number>();
    for (const h of inRound) count.set(h.playerId, (count.get(h.playerId) ?? 0) + 1);
    const most = Math.max(0, ...count.values());
    const regulars =
      most >= 2
        ? [...count.entries()]
            .filter(([, n]) => n === most)
            .map(([id]) => playerName(id))
            .sort()
        : [];
    const posCount = new Map<string, number>();
    for (const h of inRound) if (h.positionId) posCount.set(h.positionId, (posCount.get(h.positionId) ?? 0) + 1);
    const [topPos, topPosN] = [...posCount.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    return {
      round,
      picks: inRound.length,
      regulars,
      times: most,
      position: topPos
        ? {
            name: positionName.get(topPos)?.name ?? "",
            color: positionName.get(topPos)?.color ?? "",
            share: Math.round((100 * topPosN) / inRound.length),
          }
        : null,
    };
  });

  // ---- League
  const seen = new Set<string>();
  const returning = draftedSeasons
    .map((s) => {
      const ids = [...new Set(rows.filter((h) => h.seasonId === s.id).map((h) => h.playerId))];
      const back = ids.filter((id) => seen.has(id)).length;
      ids.forEach((id) => seen.add(id));
      return { season: s.name, returning: back, new: ids.length - back };
    })
    // The first season is all new players by definition
    .slice(1);

  const teammates = new Map<string, { seasons: number; titles: number; deals: number }>();
  const groups = new Map<string, HistoryRow[]>();
  for (const h of rows)
    if (h.teamName) groups.set(`${h.seasonId}:${h.teamName}`, [...(groups.get(`${h.seasonId}:${h.teamName}`) ?? []), h]);
  for (const [key, members] of groups) {
    const seasonId = members[0].seasonId;
    const won = !!teamOf.get(key)?.champion;
    const ids = [...new Set(members.map((m) => m.playerId))].sort();
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = `${ids[i]}|${ids[j]}`;
        const cur = teammates.get(k) ?? { seasons: 0, titles: 0, deals: 0 };
        teammates.set(k, {
          seasons: cur.seasons + 1,
          titles: cur.titles + (won ? 1 : 0),
          deals: cur.deals + (isDeal(seasonId, ids[i], ids[j]) ? 1 : 0),
        });
      }
  }
  const pairName = (k: string) =>
    k
      .split("|")
      .map((id) => playerName(id))
      .join(" & ");
  const duos: Leader[] = best([...teammates.entries()], ([, v]) => (v.seasons >= 2 ? v.seasons : 0)).map(({ r: [k, v], s }) => ({
    name: pairName(k),
    value: plural(s, "season"),
    detail:
      [v.titles ? `${v.titles} 👑 together` : "", v.deals ? `${v.deals} as a package deal` : ""].filter(Boolean).join(" · ") || undefined,
    chain: v.deals * 2 > v.seasons,
    score: s,
  }));
  const winningDuos: Leader[] = best([...teammates.entries()], ([, v]) => (v.titles >= 2 ? v.titles : 0)).map(({ r: [k, v], s }) => ({
    name: pairName(k),
    value: `${s} 👑`,
    detail: `teammates ${plural(v.seasons, "season")}${v.deals ? ` · ${v.deals} as a package deal` : ""}`,
    chain: v.deals * 2 > v.seasons,
    score: s,
  }));

  const positions = input.positions
    .map((pos) => {
      const ps = picked.filter((h) => h.positionId === pos.id);
      return { ...pos, count: ps.length, average: ps.length ? avg(ps.map((h) => h.overall!)) : 0 };
    })
    .filter((p) => p.count > 0)
    .sort((a, b) => a.average - b.average);

  return {
    totals: {
      seasons: draftedSeasons.length,
      players: players.length,
      picks: picked.length,
      champions: teams.filter((t) => t.champion && draftedIndex.has(t.seasonId)).length,
    },
    players: { mostSeasons, mostTitles, consistent, firstRounders, numberOnes, longestStreak, mostCaptains, risers, fallers },
    captains: { mostCaptained, captainTitles, favorites, winningSlots },
    rounds,
    league: { returning, duos, winningDuos, positions },
  };
}

export type Analytics = ReturnType<typeof computeAnalytics>;
