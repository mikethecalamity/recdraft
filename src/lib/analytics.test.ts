import { describe, expect, it } from "vitest";
import { computeAnalytics, type HistoryRow, type TeamRow } from "./analytics";

const names: Record<string, string> = { a: "Ann", b: "Bo", c: "Cy", d: "Di" };
const h = (playerId: string, seasonId: string, overall: number | null, teamName: string, isCaptain = false): HistoryRow => ({
  playerId,
  seasonId,
  round: overall ? Math.ceil(overall / 2) : 1,
  overall,
  positionId: null,
  teamName,
  isCaptain,
});
const t = (seasonId: string, name: string, captainId: string, draftSlot: number, champion = false): TeamRow => ({
  seasonId,
  name,
  captainId,
  draftSlot,
  champion,
});

const data = computeAnalytics({
  seasons: [
    { id: "s1", name: "2025 Fall" },
    { id: "s2", name: "2026 Spring" },
  ],
  history: [
    h("a", "s1", null, "Team Ann", true),
    h("b", "s1", null, "Team Bo", true),
    h("c", "s1", 1, "Team Ann"),
    h("d", "s1", 2, "Team Bo"),
    h("a", "s2", null, "Team Ann", true),
    h("b", "s2", null, "Team Bo", true),
    h("c", "s2", 2, "Team Ann"),
    h("d", "s2", 1, "Team Bo"),
  ],
  teams: [t("s1", "Team Ann", "a", 1, true), t("s1", "Team Bo", "b", 2), t("s2", "Team Ann", "a", 2, true), t("s2", "Team Bo", "b", 1)],
  links: [
    { seasonId: "s1", a: "a", b: "c" },
    { seasonId: "s2", a: "a", b: "c" },
  ],
  playerName: (id) => names[id],
  positions: [],
});

describe("computeAnalytics", () => {
  it("splits returning players: back from the season before, back after a break, and new", () => {
    const three = computeAnalytics({
      seasons: [
        { id: "s1", name: "2025 Fall" },
        { id: "s2", name: "2026 Spring" },
        { id: "s3", name: "2026 Fall" },
      ],
      history: [
        h("a", "s1", null, "Team Ann", true),
        h("c", "s1", 1, "Team Ann"),
        h("a", "s2", null, "Team Ann", true),
        h("a", "s3", null, "Team Ann", true),
        h("c", "s3", 1, "Team Ann"),
        h("d", "s3", 2, "Team Ann"),
      ],
      teams: [t("s1", "Team Ann", "a", 1), t("s2", "Team Ann", "a", 1), t("s3", "Team Ann", "a", 1)],
      links: [],
      playerName: (id) => names[id],
      positions: [],
    });
    expect(three.league.returning[1]).toEqual({ season: "2026 Fall", returning: 1, back: 1, new: 1, backNames: ["Cy"], newNames: ["Di"] });
  });

  it("counts seasons, titles and captain titles", () => {
    expect(data.totals).toEqual({ seasons: 2, players: 4, picks: 4, champions: 2 });
    expect(data.players.mostTitles.map((l) => l.name)).toEqual(["Ann", "Cy"]);
    expect(data.captains.captainTitles[0]).toMatchObject({ name: "Ann", value: "2 🏆" });
    expect(data.captains.mostCaptained[0].detail).toBe("2 🏆 (100%)");
  });
  it("finds risers, favorites, duos and the winning draft slot", () => {
    expect(data.players.risers[0]).toMatchObject({ name: "Di", value: "▲ 1" });
    expect(data.players.fallers[0]).toMatchObject({ name: "Cy", value: "▼ 1" });
    expect(data.captains.favorites.map((f) => f.name)).toEqual(["Ann → Cy", "Bo → Di"]);
    expect(data.league.winningDuos[0]).toMatchObject({ name: "Ann & Cy", value: "2 🏆" });
    expect(data.captains.winningSlots.map((s) => s.value)).toEqual(["1 🏆", "1 🏆"]);
    expect(data.players.longestStreak[0].value).toBe("2 seasons in a row");
    // The first season (all new) is left out
    expect(data.league.returning).toEqual([{ season: "2026 Spring", returning: 4, back: 0, new: 0, backNames: [], newNames: [] }]);
  });
});

describe("ties and package deals", () => {
  it("ranks ties together and keeps every tie in the top scores", async () => {
    const { rankTies, topDistinct } = await import("./analytics");
    expect(rankTies([10, 9, 9, 8, 8, 7])).toEqual([1, 2, 2, 4, 4, 6]);
    const rows = [10, 9, 9, 8, 8, 7].map((score) => ({ score }));
    expect(topDistinct(rows, 3).map((r) => r.score)).toEqual([10, 9, 9, 8, 8]);
  });
  it("marks pairs that were mostly package deals", () => {
    expect(data.captains.favorites[0]).toMatchObject({ name: "Ann → Cy", chain: true });
    expect(data.captains.favorites[1]).toMatchObject({ name: "Bo → Di", chain: false });
    expect(data.league.winningDuos[0].chain).toBe(true);
  });
});
