/**
 * League analytics from draft history: records, captain stats, rounds, positions and
 * league trends. Pure (no database): the page loads the rows and passes them in.
 * Every list comes back best first with a score (ties alphabetical by the league's
 * sort); the page shows the top few scores, ties sharing a rank.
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
  /** Picks set before the draft (captains, package deals): nobody "took" them */
  locked?: { seasonId: string; playerId: string }[];
  playerName: (id: string) => string;
  /** Tie-break order (the league's default sort: first or last name) */
  sortKey?: (id: string) => string;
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
  /** Tie-break (alphabetical by the league's sort) */
  key?: string;
  /** What's behind the number (tap or hover), e.g. the seasons */
  tip?: string[];
}

const LIMIT = 100;
const best = <T>(rows: T[], score: (r: T) => number) =>
  rows
    .map((r) => ({ r, s: score(r) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, LIMIT * 2);

/** Best first; ties alphabetical (by the league's default sort) */
const order = (rows: Leader[]) =>
  [...rows].sort((a, b) => b.score - a.score || (a.key ?? a.name).localeCompare(b.key ?? b.name)).slice(0, LIMIT);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Ranks with ties: 1, 2, 2, 4 */
export function rankTies(scores: number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length);
}

/** The entries whose score is among the `n` best distinct scores (ties all included) */
export function topDistinct<T extends { score: number }>(rows: T[], n: number): T[] {
  const keep = new Set([...new Set(rows.map((r) => r.score))].sort((a, b) => b - a).slice(0, Math.max(1, n)));
  return rows.filter((r) => keep.has(r.score));
}

export function computeAnalytics(input: AnalyticsInput) {
  const { seasons, history, teams, playerName } = input;
  const keyOf = input.sortKey ?? playerName;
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
  const lockedSet = new Set((input.locked ?? []).map((l) => `${l.seasonId}:${l.playerId}`));
  // The first player actually drafted each season , excluding captains and package deals
  const firstPick = new Map(
    draftedSeasons.flatMap((season) => {
      const first = picked
        .filter((h) => h.seasonId === season.id && !lockedSet.has(`${h.seasonId}:${h.playerId}`))
        .sort((a, b) => a.overall! - b.overall!)[0];
      return first ? [[season.id, first] as const] : [];
    }),
  );

  const byPlayer = new Map<string, HistoryRow[]>();
  for (const h of rows) byPlayer.set(h.playerId, [...(byPlayer.get(h.playerId) ?? []), h]);
  const players = [...byPlayer.entries()].map(([id, hs]) => {
    const sorted = [...hs].sort((a, b) => seasonIndex.get(a.seasonId)! - seasonIndex.get(b.seasonId)!);
    return { id, name: playerName(id), key: keyOf(id), rows: sorted, picks: sorted.filter((h) => !h.isCaptain && h.overall) };
  });
  type P = (typeof players)[number];
  const leader = (p: P, value: string, score: number, detail?: string, tip?: string[]): Leader => ({
    name: p.name,
    key: p.key,
    value,
    score,
    detail,
    tip,
  });
  // Tips list seasons newest first
  const newest = <T extends { seasonId: string }>(xs: T[]) =>
    [...xs].sort((a, b) => seasonIndex.get(b.seasonId)! - seasonIndex.get(a.seasonId)!);
  const sn = (id: string) => seasonName.get(id) ?? "";
  const trophy = (h: HistoryRow) => (team(h)?.champion ? " 🏆" : "");
  const seasonLine = (h: HistoryRow) => `${sn(h.seasonId)}${h.teamName ? ` · ${h.teamName}` : ""}${trophy(h)}`;
  const pickLine = (h: HistoryRow) => `${sn(h.seasonId)} #${h.overall}`;
  const onePerSeason = (hs: HistoryRow[]) => [...new Map(hs.map((h) => [h.seasonId, h])).values()];

  // ---- Player records
  const seasonsOf = (p: P) => new Set(p.rows.map((h) => h.seasonId)).size;
  const mostSeasons = best(players, seasonsOf).map(({ r: p, s }) =>
    leader(p, plural(s, "season"), s, undefined, newest(onePerSeason(p.rows)).map(seasonLine)),
  );

  const titlesOf = (p: P) => p.rows.filter((h) => team(h)?.champion);
  const mostTitles = best(players, (p) => titlesOf(p).length).map(({ r: p, s }) =>
    leader(p, `${s} 🏆`, s, `Latest: ${seasonName.get(titlesOf(p).at(-1)!.seasonId)}`, newest(onePerSeason(titlesOf(p))).map(seasonLine)),
  );

  // Taken in about the same spot every time: smallest spread between their earliest and latest pick (3+ drafts)
  const consistent: Leader[] = players
    .filter((p) => p.picks.length >= 3)
    .map((p) => {
      const spots = p.picks.map((h) => h.overall!);
      const lo = Math.min(...spots);
      const hi = Math.max(...spots);
      const mean = avg(spots);
      const sd = Math.sqrt(avg(spots.map((x) => (x - mean) ** 2)));
      return leader(
        p,
        hi === lo ? `#${lo} every time` : `within ${plural(hi - lo, "pick")}`,
        1000 - (hi - lo),
        hi === lo ? plural(p.picks.length, "draft") : `#${lo}–#${hi} · usually ±${sd.toFixed(1)} · ${plural(p.picks.length, "draft")}`,
        newest(p.picks).map(pickLine),
      );
    });

  const firstCount = new Map<string, number>();
  for (const h of firstPick.values()) firstCount.set(h.playerId, (firstCount.get(h.playerId) ?? 0) + 1);
  const numberOnes = best(players, (p) => firstCount.get(p.id) ?? 0).map(({ r: p, s }) =>
    leader(
      p,
      plural(s, "time"),
      s,
      `out of ${plural(seasonsOf(p), "season")} played`,
      newest([...firstPick.values()].filter((h) => h.playerId === p.id)).map((h) => sn(h.seasonId)),
    ),
  );

  // Seasons in a row (in league order, counting only seasons that had a draft)
  const streakRun = (p: P) => {
    const idx = [...new Set(p.rows.map((h) => draftedIndex.get(h.seasonId)!))].sort((a, b) => a - b);
    let top = { start: 0, len: 0 };
    let run = 0;
    idx.forEach((v, i) => {
      run = i > 0 && v === idx[i - 1] + 1 ? run + 1 : 1;
      if (run > top.len) top = { start: v - run + 1, len: run };
    });
    return top;
  };
  const streakOf = (p: P) => streakRun(p).len;
  const longestStreak = best(players, streakOf).map(({ r: p, s }) => {
    const run = streakRun(p);
    const names = draftedSeasons.slice(run.start, run.start + run.len).map((x) => x.name);
    return leader(p, `${plural(s, "season")} in a row`, s, undefined, [`${names[0]} → ${names.at(-1)}`, ...[...names].reverse()]);
  });
  const captainsOf = (p: P) =>
    new Set(
      p.rows
        .filter((h) => !h.isCaptain)
        .map((h) => team(h)?.captainId)
        .filter(Boolean),
    ).size;
  const captainTip = (p: P) => {
    const by = new Map<string, string[]>();
    for (const h of newest(p.rows.filter((h) => !h.isCaptain))) {
      const c = team(h)?.captainId;
      if (c) by.set(c, [...(by.get(c) ?? []), sn(h.seasonId)]);
    }
    return [...by].map(([c, ss]) => `${playerName(c)}: ${ss.join(", ")}`);
  };
  const mostCaptains = best(players, captainsOf).map(({ r: p, s }) => leader(p, plural(s, "captain"), s, undefined, captainTip(p)));

  // Draft spot from one season they played to the next
  // Draft spot change between back-to-back seasons (a season off in between doesn't count)
  const moves = players.flatMap((p) =>
    p.picks
      .slice(1)
      .map((h, i) => ({ p, change: p.picks[i].overall! - h.overall!, from: p.picks[i], to: h }))
      .filter((m) => draftedIndex.get(m.to.seasonId)! === draftedIndex.get(m.from.seasonId)! + 1),
  );
  const describe = (m: { from: HistoryRow; to: HistoryRow }) =>
    `#${m.from.overall} (${seasonName.get(m.from.seasonId)}) → #${m.to.overall} (${seasonName.get(m.to.seasonId)})`;
  const risers = best(moves, (m) => m.change).map(({ r: m, s }) => leader(m.p, `▲ ${s}`, s, describe(m), newest(m.p.picks).map(pickLine)));
  const fallers = best(moves, (m) => -m.change).map(({ r: m, s }) =>
    leader(m.p, `▼ ${s}`, s, describe(m), newest(m.p.picks).map(pickLine)),
  );

  // Career: the biggest jump between any earlier season and any later one (not just back-to-back)
  const careerMove = (p: P, up: boolean) => {
    let top: { change: number; from: HistoryRow; to: HistoryRow } | null = null;
    for (let i = 0; i < p.picks.length; i++)
      for (let j = i + 1; j < p.picks.length; j++) {
        const change = (p.picks[i].overall! - p.picks[j].overall!) * (up ? 1 : -1);
        if (change > 0 && (!top || change > top.change)) top = { change, from: p.picks[i], to: p.picks[j] };
      }
    return top;
  };
  const careerOf = (up: boolean) =>
    players.flatMap((p) => {
      const m = careerMove(p, up);
      return m ? [{ p, ...m }] : [];
    });
  const careerRisers = best(careerOf(true), (m) => m.change).map(({ r: m, s }) =>
    leader(m.p, `▲ ${s}`, s, describe(m), newest(m.p.picks).map(pickLine)),
  );
  const careerFallers = best(careerOf(false), (m) => m.change).map(({ r: m, s }) =>
    leader(m.p, `▼ ${s}`, s, describe(m), newest(m.p.picks).map(pickLine)),
  );

  // ---- Captains
  const captains = new Map<string, TeamRow[]>();
  for (const t of teams.filter((t) => draftedIndex.has(t.seasonId))) captains.set(t.captainId, [...(captains.get(t.captainId) ?? []), t]);
  const captainList = [...captains.entries()].map(([id, ts]) => ({ id, teams: ts, wins: ts.filter((t) => t.champion).length }));
  const pct = (c: (typeof captainList)[number]) => Math.round((100 * c.wins) / c.teams.length);
  const captainLeader = (id: string, value: string, score: number, detail?: string, tip?: string[]): Leader => ({
    name: playerName(id),
    key: keyOf(id),
    value,
    score,
    detail,
    tip,
  });
  const teamLine = (t: TeamRow) => `${sn(t.seasonId)} · ${t.name}${t.champion ? " 🏆" : ""}`;
  const mostCaptained = best(captainList, (c) => c.teams.length).map(({ r: c, s }) =>
    captainLeader(c.id, plural(s, "time"), s, c.wins ? `${c.wins} 🏆 (${pct(c)}%)` : "no titles", newest(c.teams).map(teamLine)),
  );
  const captainTitles = best(captainList, (c) => c.wins).map(({ r: c, s }) =>
    captainLeader(
      c.id,
      `${s} 🏆`,
      s,
      `out of ${plural(c.teams.length, "season")} as captain (${pct(c)}%)`,
      newest(c.teams.filter((t) => t.champion)).map(teamLine),
    ),
  );

  // The player each captain had most (drafted or packaged), twice or more
  const pairs = new Map<string, { n: number; deals: number; seasons: HistoryRow[] }>();
  for (const h of picked) {
    const c = team(h)?.captainId;
    if (!c || c === h.playerId) continue;
    const cur = pairs.get(`${c}|${h.playerId}`) ?? { n: 0, deals: 0, seasons: [] };
    pairs.set(`${c}|${h.playerId}`, {
      n: cur.n + 1,
      deals: cur.deals + (isDeal(h.seasonId, c, h.playerId) ? 1 : 0),
      seasons: [...cur.seasons, h],
    });
  }
  // hideDeals: seasons they were a package deal don't count ("Hide package deals")
  const favoritesOf = (hideDeals: boolean): Leader[] =>
    best(
      [...pairs.entries()].map(([key, v]) => {
        const [c, p] = key.split("|");
        const seasons = hideDeals ? v.seasons.filter((h) => !isDeal(h.seasonId, c, p)) : v.seasons;
        return [key, { n: seasons.length, deals: hideDeals ? 0 : v.deals, seasons }] as const;
      }),
      ([, v]) => (v.n >= 2 ? v.n : 0),
    ).map(({ r: [key, v], s }) => {
      const [c, p] = key.split("|");
      return {
        name: `${playerName(c)} → ${playerName(p)}`,
        key: `${keyOf(c)} ${keyOf(p)}`,
        value: plural(s, "time"),
        // Every time a package deal: the 🔗 says it
        detail: v.deals && v.deals !== v.n ? `${v.deals} as a package deal` : undefined,
        chain: v.deals * 2 > v.n,
        score: s,
        tip: newest(v.seasons).map(
          (h) => `${sn(h.seasonId)} · round ${h.round ?? "?"}${isDeal(h.seasonId, c, p) ? " 🔗" : ""}${trophy(h)}`,
        ),
      };
    });
  const favorites = favoritesOf(false);

  // Which draft slot (round 1 order) the champion picked from
  const slotWins = new Map<number, TeamRow[]>();
  for (const t of teams)
    if (t.champion && t.draftSlot && draftedIndex.has(t.seasonId)) slotWins.set(t.draftSlot, [...(slotWins.get(t.draftSlot) ?? []), t]);
  const winningSlots: Leader[] = [...slotWins.entries()].map(([slot, ts]) => ({
    name: `Pick #${slot}`,
    value: `${ts.length} 🏆`,
    score: ts.length,
    key: String(slot).padStart(3, "0"),
    tip: newest(ts).map((t) => `${sn(t.seasonId)} · ${t.name} (${playerName(t.captainId)})`),
  }));

  // ---- Rounds: who goes in each round most often, and how often that is out of all their drafts
  const roundCount = Math.max(0, ...picked.map((h) => h.round ?? 0));
  const draftsOf = new Map(players.map((p) => [p.id, p.picks.length]));
  const rounds = Array.from({ length: roundCount }, (_, i) => i + 1).map((round) => {
    const count = new Map<string, number>();
    const when = new Map<string, HistoryRow[]>();
    for (const h of picked)
      if (h.round === round) {
        count.set(h.playerId, (count.get(h.playerId) ?? 0) + 1);
        when.set(h.playerId, [...(when.get(h.playerId) ?? []), h]);
      }
    // Everyone taken in this round twice or more, most first
    const ranking = order(
      [...count.entries()]
        .filter(([, n]) => n >= 2)
        .map(([id, n]) => ({
          name: playerName(id),
          key: keyOf(id),
          value: `${plural(n, "time")} (${Math.round((100 * n) / (draftsOf.get(id) || n))}%)`,
          score: n,
          tip: [...newest(when.get(id) ?? []).map(pickLine), `${n} of ${plural(draftsOf.get(id) || n, "draft")}`],
        })),
    );
    return { round, ranking };
  });

  // ---- League
  // Returning: played the season before. Back: played in the league before, but not the season before. New: first season.
  const seen = new Set<string>();
  let previous = new Set<string>();
  const sorted = (ids: string[]) =>
    ids
      .map((id) => ({ name: playerName(id), key: keyOf(id) }))
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((x) => x.name);
  const returning = draftedSeasons
    .map((s) => {
      const ids = [...new Set(rows.filter((h) => h.seasonId === s.id).map((h) => h.playerId))];
      const again = ids.filter((id) => previous.has(id));
      const back = ids.filter((id) => seen.has(id) && !previous.has(id));
      const fresh = ids.filter((id) => !seen.has(id));
      ids.forEach((id) => seen.add(id));
      previous = new Set(ids);
      return {
        season: s.name,
        returning: again.length,
        back: back.length,
        new: fresh.length,
        backNames: sorted(back),
        newNames: sorted(fresh),
      };
    })
    // The first season is all new players by definition
    .slice(1);

  const groups = new Map<string, HistoryRow[]>();
  for (const h of rows)
    if (h.teamName) groups.set(`${h.seasonId}:${h.teamName}`, [...(groups.get(`${h.seasonId}:${h.teamName}`) ?? []), h]);
  type Together = { seasonId: string; team: string; won: boolean; deal: boolean };
  const teammates = new Map<string, { seasons: number; titles: number; deals: number; when: Together[] }>();
  // The same, leaving out seasons they were a package deal ("Hide package deals")
  const teammatesNoDeals = new Map<string, { seasons: number; titles: number; deals: number; when: Together[] }>();
  for (const [key, members] of groups) {
    const seasonId = members[0].seasonId;
    const won = !!teamOf.get(key)?.champion;
    const ids = [...new Set(members.map((m) => m.playerId))].sort();
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = `${ids[i]}|${ids[j]}`;
        const deal = isDeal(seasonId, ids[i], ids[j]);
        const t: Together = { seasonId, team: members[0].teamName ?? "", won, deal };
        for (const map of deal ? [teammates] : [teammates, teammatesNoDeals]) {
          const cur = map.get(k) ?? { seasons: 0, titles: 0, deals: 0, when: [] };
          map.set(k, {
            seasons: cur.seasons + 1,
            titles: cur.titles + (won ? 1 : 0),
            deals: cur.deals + (deal ? 1 : 0),
            when: [...cur.when, t],
          });
        }
      }
  }
  const togetherTip = (ws: Together[], onlyWins = false) =>
    newest(ws.filter((w) => !onlyWins || w.won)).map((w) => `${sn(w.seasonId)} · ${w.team}${w.won ? " 🏆" : ""}${w.deal ? " 🔗" : ""}`);
  const groupName = (k: string) =>
    k
      .split("|")
      .map((id) => ({ name: playerName(id), key: keyOf(id) }))
      .sort((a, b) => a.key.localeCompare(b.key));
  const groupLeader = (k: string, value: string, score: number, detail?: string, chain?: boolean, tip?: string[]): Leader => {
    const people = groupName(k);
    return { name: people.map((p) => p.name).join(" & "), key: people.map((p) => p.key).join(" "), value, score, detail, chain, tip };
  };
  const duosOf = (map: typeof teammates) =>
    best([...map.entries()], ([, v]) => (v.seasons >= 2 ? v.seasons : 0)).map(({ r: [k, v], s }) =>
      groupLeader(
        k,
        plural(s, "season"),
        s,
        // Every season a package deal: the 🔗 says it, no need to count it
        [v.titles ? `${v.titles} 🏆 together` : "", v.deals && v.deals !== v.seasons ? `${v.deals} as a package deal` : ""]
          .filter(Boolean)
          .join(" · ") || undefined,
        v.deals * 2 > v.seasons,
        togetherTip(v.when),
      ),
    );
  const winningDuosOf = (map: typeof teammates) =>
    best([...map.entries()], ([, v]) => (v.titles >= 2 ? v.titles : 0)).map(({ r: [k, v], s }) =>
      groupLeader(
        k,
        `${s} 🏆`,
        s,
        `teammates ${plural(v.seasons, "season")}${v.deals && v.deals !== v.seasons ? ` · ${v.deals} as a package deal` : ""}`,
        v.deals * 2 > v.seasons,
        togetherTip(v.when, true),
      ),
    );

  // Groups of 3 and 4 who won together more than once
  // hideDeals: a win doesn't count for a group if any two of them were a package deal that season
  const groupWins = (size: number, hideDeals = false) => {
    const wins = new Map<string, Together[]>();
    const combos = (ids: string[], k: number, start = 0, acc: string[] = []): string[][] =>
      acc.length === k ? [acc] : ids.slice(start).flatMap((id, i) => combos(ids, k, start + i + 1, [...acc, id]));
    for (const [key, members] of groups) {
      if (!teamOf.get(key)?.champion) continue;
      const seasonId = members[0].seasonId;
      const ids = [...new Set(members.map((m) => m.playerId))].sort();
      if (ids.length > 16) continue;
      for (const c of combos(ids, size)) {
        const deal = c.some((a, i) => c.slice(i + 1).some((b) => isDeal(seasonId, a, b)));
        if (hideDeals && deal) continue;
        const k = c.join("|");
        wins.set(k, [...(wins.get(k) ?? []), { seasonId, team: members[0].teamName ?? "", won: true, deal }]);
      }
    }
    return order(
      [...wins.entries()]
        .filter(([, ws]) => ws.length >= 2)
        .map(([k, ws]) => groupLeader(k, `${ws.length} 🏆`, ws.length, undefined, undefined, togetherTip(ws))),
    );
  };

  // ---- Positions
  const positions = input.positions
    .map((pos) => {
      const ps = picked.filter((h) => h.positionId === pos.id);
      return {
        ...pos,
        count: ps.length,
        average: ps.length ? avg(ps.map((h) => h.overall!)) : 0,
        tip: [`${plural(ps.length, "pick")} over ${plural(new Set(ps.map((h) => h.seasonId)).size, "draft")}`],
      };
    })
    .filter((p) => p.count > 0)
    .sort((a, b) => a.average - b.average);
  const firstPosition = new Map<string, number>();
  for (const h of firstPick.values()) if (h.positionId) firstPosition.set(h.positionId, (firstPosition.get(h.positionId) ?? 0) + 1);
  const firstOfPosition = (id: string) =>
    newest([...firstPick.values()].filter((h) => h.positionId === id)).map((h) => `${sn(h.seasonId)} · ${playerName(h.playerId)}`);
  const firstOff: Leader[] = order(
    input.positions
      .filter((p) => firstPosition.get(p.id))
      .map((p) => {
        const n = firstPosition.get(p.id)!;
        const of = [...firstPosition.values()].reduce((sum, x) => sum + x, 0);
        return { name: p.name, value: `${plural(n, "draft")} (${Math.round((100 * n) / of)}%)`, score: n, tip: firstOfPosition(p.id) };
      }),
  );
  // ---- Position trends, adjusted for how many of each position there are
  const posRows = picked.filter((h) => h.positionId && h.round);
  const posList = input.positions.filter((p) => posRows.some((h) => h.positionId === p.id));
  const totalPos = posRows.length;
  const byPos = new Map(posList.map((p) => [p.id, posRows.filter((h) => h.positionId === p.id)]));
  const roundsUsed = Math.max(0, ...posRows.map((h) => h.round!));

  // 1. Share of each round's picks vs the position's share of all picks (1.8× = picked almost twice as often as expected)
  const lift = Array.from({ length: roundsUsed }, (_, i) => i + 1).map((round) => {
    const inRound = posRows.filter((h) => h.round === round);
    return {
      round,
      cells: posList.map((p) => {
        const expected = byPos.get(p.id)!.length / totalPos;
        const actual = inRound.length ? inRound.filter((h) => h.positionId === p.id).length / inRound.length : 0;
        return { positionId: p.id, ratio: expected ? actual / expected : 0 };
      }),
    };
  });

  // 2. % of each position already drafted by the end of each round
  const goneBy = posList.map((p) => {
    const rowsP = byPos.get(p.id)!;
    return {
      position: p,
      points: Array.from({ length: roundsUsed }, (_, i) =>
        Math.round((100 * rowsP.filter((h) => h.round! <= i + 1).length) / rowsP.length),
      ),
    };
  });

  // 3. Average pick where the first and last of each position goes, per draft
  const avgPicks = draftedSeasons.length ? avg(draftedSeasons.map((sn) => picked.filter((h) => h.seasonId === sn.id).length)) : 0;
  const firstLast = posList
    .map((p) => {
      const firsts: number[] = [];
      const lasts: number[] = [];
      for (const sn of draftedSeasons) {
        const spots = byPos
          .get(p.id)!
          .filter((h) => h.seasonId === sn.id)
          .map((h) => h.overall!);
        if (spots.length) {
          firsts.push(Math.min(...spots));
          lasts.push(Math.max(...spots));
        }
      }
      return { position: p, first: firsts.length ? avg(firsts) : 0, last: lasts.length ? avg(lasts) : 0 };
    })
    .filter((x) => x.first);

  // 4. Average round of a team's first player at each position (captains count), every team vs champions
  const teamFirst = posList.map((p) => {
    const all: number[] = [];
    const champs: number[] = [];
    for (const [key, members] of groups) {
      const rounds = members.filter((h) => h.positionId === p.id && h.round).map((h) => h.round!);
      if (!rounds.length) continue;
      const first = Math.min(...rounds);
      all.push(first);
      if (teamOf.get(key)?.champion) champs.push(first);
    }
    return { position: p, all: all.length ? avg(all) : null, champions: champs.length ? avg(champs) : null };
  });

  // Taken earliest at each position (2+ drafts there)
  const positionStars = input.positions.flatMap((pos) => {
    const leaders = order(
      players
        .map((p) => ({ p, spots: p.picks.filter((h) => h.positionId === pos.id).map((h) => h.overall!) }))
        .filter((x) => x.spots.length >= 2)
        .map((x) =>
          leader(
            x.p,
            `avg #${avg(x.spots).toFixed(1)}`,
            1000 - avg(x.spots),
            `average pick over ${plural(x.spots.length, "draft")}`,
            newest(x.p.picks.filter((h) => h.positionId === pos.id)).map(pickLine),
          ),
        ),
    );
    return leaders.length ? [{ position: pos, leaders }] : [];
  });

  return {
    totals: {
      seasons: draftedSeasons.length,
      players: players.length,
      picks: picked.length,
      champions: teams.filter((t) => t.champion && draftedIndex.has(t.seasonId)).length,
    },
    totalsTips: {
      seasons: [...draftedSeasons].reverse().map((x) => x.name),
      champions: newest(teams.filter((t) => t.champion && draftedIndex.has(t.seasonId))).map(
        (t) => `${sn(t.seasonId)} · ${t.name} (${playerName(t.captainId)})`,
      ),
    },
    players: {
      mostSeasons: order(mostSeasons),
      mostTitles: order(mostTitles),
      consistent: order(consistent),
      numberOnes: order(numberOnes),
      longestStreak: order(longestStreak),
      mostCaptains: order(mostCaptains),
      risers: order(risers),
      fallers: order(fallers),
      careerRisers: order(careerRisers),
      careerFallers: order(careerFallers),
    },
    captains: {
      mostCaptained: order(mostCaptained),
      captainTitles: order(captainTitles),
      favorites: order(favorites),
      favoritesNoDeals: order(favoritesOf(true)),
      winningSlots: order(winningSlots),
    },
    rounds,
    league: {
      returning,
      duos: order(duosOf(teammates)),
      winningDuos: order(winningDuosOf(teammates)),
      winningTrios: groupWins(3),
      winningQuartets: groupWins(4),
      // "Hide package deals": the same lists without seasons they were a package deal
      noDeals: {
        duos: order(duosOf(teammatesNoDeals)),
        winningDuos: order(winningDuosOf(teammatesNoDeals)),
        winningTrios: groupWins(3, true),
        winningQuartets: groupWins(4, true),
      },
    },
    positions: {
      averages: positions,
      firstOff,
      stars: positionStars,
      list: posList,
      lift,
      goneBy,
      firstLast: { rows: firstLast, picksPerDraft: Math.round(avgPicks) },
      teamFirst,
    },
  };
}

export type Analytics = ReturnType<typeof computeAnalytics>;
