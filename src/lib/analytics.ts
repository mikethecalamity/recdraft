/**
 * League analytics from draft history: records, captain stats and league trends.
 * Pure (no database): the page loads the rows and passes them in.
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
  playerName: (id: string) => string;
  positions: { id: string; name: string; color: string }[];
}

export interface Leader {
  name: string;
  value: string;
  detail?: string;
}

const top = <T>(rows: T[], score: (r: T) => number, n = 5) =>
  rows
    .filter((r) => score(r) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, n);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

export function computeAnalytics(input: AnalyticsInput) {
  const { seasons, history, teams, playerName } = input;
  const seasonIndex = new Map(seasons.map((s, i) => [s.id, i]));
  const seasonName = new Map(seasons.map((s) => [s.id, s.name]));
  const rows = history.filter((h) => seasonIndex.has(h.seasonId));
  const teamOf = new Map(teams.map((t) => [`${t.seasonId}:${t.name}`, t]));
  const team = (h: HistoryRow) => (h.teamName ? teamOf.get(`${h.seasonId}:${h.teamName}`) : undefined);
  const picked = rows.filter((h) => !h.isCaptain && h.overall);
  const draftedSeasons = seasons.filter((s) => rows.some((h) => h.seasonId === s.id));

  const byPlayer = new Map<string, HistoryRow[]>();
  for (const h of rows) byPlayer.set(h.playerId, [...(byPlayer.get(h.playerId) ?? []), h]);
  const players = [...byPlayer.entries()].map(([id, hs]) => ({
    id,
    name: playerName(id),
    rows: [...hs].sort((a, b) => seasonIndex.get(a.seasonId)! - seasonIndex.get(b.seasonId)!),
  }));

  // ---- Player records
  const mostSeasons: Leader[] = top(players, (p) => new Set(p.rows.map((h) => h.seasonId)).size).map((p) => ({
    name: p.name,
    value: plural(new Set(p.rows.map((h) => h.seasonId)).size, "season"),
  }));

  const titles = (p: (typeof players)[number]) => p.rows.filter((h) => team(h)?.champion);
  const mostTitles: Leader[] = top(players, (p) => titles(p).length).map((p) => ({
    name: p.name,
    value: `${titles(p).length} 👑`,
    detail: titles(p)
      .map((h) => seasonName.get(h.seasonId))
      .join(", "),
  }));

  const pickedBy = (p: (typeof players)[number]) => p.rows.filter((h) => !h.isCaptain && h.overall);
  const bestAverage: Leader[] = players
    .filter((p) => pickedBy(p).length >= 2)
    .map((p) => ({ p, a: avg(pickedBy(p).map((h) => h.overall!)) }))
    .sort((x, y) => x.a - y.a)
    .slice(0, 5)
    .map(({ p, a }) => ({ name: p.name, value: `#${a.toFixed(1)}`, detail: `average pick over ${plural(pickedBy(p).length, "draft")}` }));
  const firstRounders: Leader[] = top(players, (p) => pickedBy(p).filter((h) => h.round === 1).length).map((p) => ({
    name: p.name,
    value: plural(pickedBy(p).filter((h) => h.round === 1).length, "time"),
  }));
  const numberOnes: Leader[] = top(players, (p) => pickedBy(p).filter((h) => h.overall === 1).length).map((p) => ({
    name: p.name,
    value: plural(pickedBy(p).filter((h) => h.overall === 1).length, "time"),
  }));

  // Seasons in a row (in league order, counting only seasons that had a draft)
  const draftedIndex = new Map(draftedSeasons.map((s, i) => [s.id, i]));
  const streakOf = (p: (typeof players)[number]) => {
    const idx = [...new Set(p.rows.map((h) => draftedIndex.get(h.seasonId)!))].sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    idx.forEach((v, i) => {
      run = i > 0 && v === idx[i - 1] + 1 ? run + 1 : 1;
      best = Math.max(best, run);
    });
    return best;
  };
  const longestStreak: Leader[] = top(players, streakOf).map((p) => ({ name: p.name, value: plural(streakOf(p), "season") + " in a row" }));
  const captainsPlayedFor = (p: (typeof players)[number]) =>
    new Set(
      p.rows
        .filter((h) => !h.isCaptain)
        .map((h) => team(h)?.captainId)
        .filter(Boolean),
    ).size;
  const mostCaptains: Leader[] = top(players, captainsPlayedFor).map((p) => ({
    name: p.name,
    value: plural(captainsPlayedFor(p), "captain"),
  }));

  // Draft spot from one season they played to the next
  const moves = players.flatMap((p) => {
    const ps = pickedBy(p);
    return ps.slice(1).map((h, i) => ({
      name: p.name,
      change: ps[i].overall! - h.overall!,
      from: ps[i],
      to: h,
    }));
  });
  const describe = (m: (typeof moves)[number]) =>
    `#${m.from.overall} (${seasonName.get(m.from.seasonId)}) → #${m.to.overall} (${seasonName.get(m.to.seasonId)})`;
  const risers: Leader[] = top(moves, (m) => m.change).map((m) => ({ name: m.name, value: `▲ ${m.change}`, detail: describe(m) }));
  const fallers: Leader[] = top(moves, (m) => -m.change).map((m) => ({ name: m.name, value: `▼ ${-m.change}`, detail: describe(m) }));

  // ---- Captains
  const captains = new Map<string, TeamRow[]>();
  for (const t of teams.filter((t) => draftedIndex.has(t.seasonId))) captains.set(t.captainId, [...(captains.get(t.captainId) ?? []), t]);
  const captainList = [...captains.entries()].map(([id, ts]) => ({
    id,
    name: playerName(id),
    teams: ts,
    wins: ts.filter((t) => t.champion).length,
  }));
  const mostCaptained: Leader[] = top(captainList, (c) => c.teams.length).map((c) => ({
    name: c.name,
    value: plural(c.teams.length, "time"),
    detail: c.wins ? `${c.wins} 👑 (${Math.round((100 * c.wins) / c.teams.length)}%)` : "no titles yet",
  }));
  const captainTitles: Leader[] = top(captainList, (c) => c.wins).map((c) => ({
    name: c.name,
    value: `${c.wins} 👑`,
    detail: `${Math.round((100 * c.wins) / c.teams.length)}% of ${plural(c.teams.length, "season")} as captain`,
  }));

  // The player each captain drafted most (twice or more)
  const pairCount = new Map<string, number>();
  for (const h of picked) {
    const c = team(h)?.captainId;
    if (c && c !== h.playerId) pairCount.set(`${c}|${h.playerId}`, (pairCount.get(`${c}|${h.playerId}`) ?? 0) + 1);
  }
  const favorites: Leader[] = top([...pairCount.entries()], ([, n]) => (n >= 2 ? n : 0)).map(([key, n]) => {
    const [c, p] = key.split("|");
    return { name: `${playerName(c)} → ${playerName(p)}`, value: plural(n, "time") };
  });

  // Which draft slot the champion picked from
  const slotWins = new Map<number, number>();
  for (const t of teams)
    if (t.champion && t.draftSlot && draftedIndex.has(t.seasonId)) slotWins.set(t.draftSlot, (slotWins.get(t.draftSlot) ?? 0) + 1);
  const winningSlots: Leader[] = [...slotWins.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([slot, n]) => ({ name: `Pick #${slot} in round 1`, value: `${n} 👑` }));

  // ---- League
  const seen = new Set<string>();
  const returning = draftedSeasons.map((s) => {
    const ids = [...new Set(rows.filter((h) => h.seasonId === s.id).map((h) => h.playerId))];
    const back = ids.filter((id) => seen.has(id)).length;
    ids.forEach((id) => seen.add(id));
    return { season: s.name, returning: back, new: ids.length - back };
  });

  const teammates = new Map<string, { seasons: number; titles: number }>();
  const groups = new Map<string, HistoryRow[]>();
  for (const h of rows)
    if (h.teamName) groups.set(`${h.seasonId}:${h.teamName}`, [...(groups.get(`${h.seasonId}:${h.teamName}`) ?? []), h]);
  for (const [key, members] of groups) {
    const won = !!teamOf.get(key)?.champion;
    const ids = [...new Set(members.map((m) => m.playerId))].sort();
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = `${ids[i]}|${ids[j]}`;
        const cur = teammates.get(k) ?? { seasons: 0, titles: 0 };
        teammates.set(k, { seasons: cur.seasons + 1, titles: cur.titles + (won ? 1 : 0) });
      }
  }
  const pairName = (k: string) =>
    k
      .split("|")
      .map((id) => playerName(id))
      .join(" & ");
  const duos: Leader[] = top([...teammates.entries()], ([, v]) => (v.seasons >= 2 ? v.seasons : 0)).map(([k, v]) => ({
    name: pairName(k),
    value: plural(v.seasons, "season"),
    detail: v.titles ? `${v.titles} 👑 together` : undefined,
  }));
  const winningDuos: Leader[] = top([...teammates.entries()], ([, v]) => (v.titles >= 2 ? v.titles : 0)).map(([k, v]) => ({
    name: pairName(k),
    value: `${v.titles} 👑`,
    detail: `teammates ${plural(v.seasons, "season")}`,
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
    players: { mostSeasons, mostTitles, bestAverage, firstRounders, numberOnes, longestStreak, mostCaptains, risers, fallers },
    captains: { mostCaptained, captainTitles, favorites, winningSlots },
    league: { returning, duos, winningDuos, positions },
  };
}

export type Analytics = ReturnType<typeof computeAnalytics>;
