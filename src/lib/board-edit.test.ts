import { describe, expect, it } from "vitest";
import { movePlayer, overallPick, positionProblem, type Placement } from "./board-edit";

describe("overallPick", () => {
  const snake = { teamCount: 4, rounds: 3, format: "snake" as const, reverseFinalRound: false };
  it("numbers snake and linear boards", () => {
    expect(overallPick(snake, { team: 0, round: 1 })).toBe(1);
    expect(overallPick(snake, { team: 0, round: 2 })).toBe(8);
    expect(overallPick(snake, { team: 3, round: 2 })).toBe(5);
    expect(overallPick({ ...snake, format: "linear" }, { team: 0, round: 2 })).toBe(5);
  });
  it("reverses the final round", () => {
    expect(overallPick({ ...snake, reverseFinalRound: true }, { team: 0, round: 3 })).toBe(12);
  });
});

describe("movePlayer", () => {
  const start: Placement = { cap: { team: 0, round: 1 }, a: { team: 1, round: 1 }, b: { team: 0, round: 2 }, c: null };
  const locked = new Set(["cap"]);
  it("moves into an open spot", () => {
    expect(movePlayer(start, "c", { team: 1, round: 2 }, locked).c).toEqual({ team: 1, round: 2 });
  });
  it("swaps with whoever is there", () => {
    const next = movePlayer(start, "a", { team: 0, round: 2 }, locked);
    expect(next.a).toEqual({ team: 0, round: 2 });
    expect(next.b).toEqual({ team: 1, round: 1 });
  });
  it("sends the occupant to Undrafted when coming from Undrafted", () => {
    const next = movePlayer(start, "c", { team: 1, round: 1 }, locked);
    expect(next.c).toEqual({ team: 1, round: 1 });
    expect(next.a).toBeNull();
  });
  it("moves to Undrafted", () => {
    expect(movePlayer(start, "b", null, locked).b).toBeNull();
  });
  it("never moves locked players", () => {
    expect(movePlayer(start, "cap", null, locked)).toBe(start);
    expect(movePlayer(start, "a", { team: 0, round: 1 }, locked)).toBe(start);
  });
});

describe("positionProblem", () => {
  // 2 teams, 3 rounds, each team needs exactly 1 Setter
  const pos: Record<string, string> = { s1: "Setter", s2: "Setter", s3: "Setter", h1: "Hitter", h2: "Hitter", h3: "Hitter", h4: "Hitter" };
  const limits = { Setter: 1, Hitter: 0 };
  const names = ["Team A", "Team B"];
  const base = { s1: { team: 0, round: 1 }, s2: null, s3: null, h1: null, h2: null, h3: null, h4: null } as Record<
    string,
    { team: number; round: number } | null
  >;
  const check = (after: typeof base) => positionProblem(base, after, (id) => pos[id], limits, 3, names);

  it("blocks a second setter", () => {
    expect(check({ ...base, s2: { team: 0, round: 2 } })).toBe("Team A already has 1 Setter");
  });
  it("blocks filling the last spots without the needed position", () => {
    const b = { ...base, h1: { team: 1, round: 1 }, h2: { team: 1, round: 2 } };
    expect(positionProblem(b, { ...b, h3: { team: 1, round: 3 } }, (id) => pos[id], limits, 3, names)).toMatch(
      /Team B still needs 1 more Setter/,
    );
  });
  it("allows good moves", () => {
    expect(check({ ...base, h1: { team: 0, round: 2 } })).toBeNull();
    expect(check({ ...base, s2: { team: 1, round: 1 } })).toBeNull();
  });
});
