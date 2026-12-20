import { describe, expect, it } from "vitest";
import type { BoardData, BoardPlayer } from "../../../lib/board-data";
import type { BoardCell } from "../../../lib/board";
import { dealTitle, statsOf, teamFull, teamMembers, withPendingPick } from "./board-logic";

const cell = (overall: number, teamId: string, extra: Partial<BoardCell> = {}): BoardCell =>
  ({ overall, teamId, playerId: null, onClock: false, marker: null, ...extra }) as unknown as BoardCell;

const player = (id: string, name: string, history: unknown[] = []): BoardPlayer => ({ id, name, history }) as unknown as BoardPlayer;

interface Opts {
  grid?: BoardCell[][];
  onClock?: BoardCell | null;
  currentTeam?: Record<string, string>;
  teams?: { id: string; captainId?: string | null }[];
  available?: string[];
  preview?: boolean;
  noBoard?: boolean;
  recent?: BoardCell[];
  made?: number;
}
const make = (o: Opts = {}): BoardData =>
  ({
    board: o.noBoard ? null : { grid: o.grid ?? [], onClock: o.onClock ?? null, made: o.made ?? 0, recent: o.recent ?? [] },
    currentTeam: o.currentTeam ?? {},
    teams: o.teams ?? [],
    players: { cap: player("cap", "Casey Brooks"), p1: player("p1", "Jordan Lee"), p2: player("p2", "Riley Stone") },
    available: o.available ?? [],
    pickable: ["x"],
    preview: o.preview ?? false,
  }) as unknown as BoardData;

describe("teamMembers", () => {
  it("lists board picks for the team, captain first", () => {
    const grid = [
      [cell(1, "A", { playerId: "p1" }), cell(2, "B", { playerId: "p2" })],
      [cell(4, "A", { playerId: "p3" }), cell(3, "B")],
    ];
    const d = make({ grid, teams: [{ id: "A", captainId: "cap" }, { id: "B" }] });
    expect(teamMembers(d, "A")).toEqual(["cap", "p1", "p3"]);
    expect(teamMembers(d, "B")).toEqual(["p2"]);
  });

  it("does not duplicate a captain who is already on the board", () => {
    const d = make({
      grid: [[cell(1, "A", { playerId: "cap" }), cell(2, "A", { playerId: "p1" })]],
      teams: [{ id: "A", captainId: "cap" }],
    });
    expect(teamMembers(d, "A")).toEqual(["cap", "p1"]);
  });

  it("counts a traded player on the new team only", () => {
    const d = make({
      grid: [[cell(1, "A", { playerId: "p1" }), cell(2, "B", { playerId: "p2" })]],
      currentTeam: { p1: "B" },
    });
    expect(teamMembers(d, "A")).toEqual([]);
    expect(teamMembers(d, "B").sort()).toEqual(["p1", "p2"]);
  });

  it("includes players only in currentTeam, with no board", () => {
    const d = make({ noBoard: true, currentTeam: { p1: "A" }, teams: [{ id: "A", captainId: "cap" }] });
    expect(teamMembers(d, "A")).toEqual(["cap", "p1"]);
  });

  it("is empty for an unknown team", () => {
    expect(teamMembers(make(), "Z")).toEqual([]);
  });
});

describe("teamFull", () => {
  const grid = (second: string | null) => [[cell(1, "A", { playerId: "p1" }), cell(2, "B", { playerId: second })]];

  it("is true when every cell in the column is filled, ignoring other teams", () => {
    expect(teamFull(make({ grid: [[cell(1, "A", { playerId: "p1" }), cell(2, "B")]] }), "A")).toBe(true);
  });

  it("is false when a cell in the column is empty", () => {
    expect(teamFull(make({ grid: grid(null) }), "B")).toBe(false);
  });

  it("is false with no board", () => {
    expect(teamFull(make({ noBoard: true }), "A")).toBe(false);
  });

  it("is false in preview", () => {
    expect(teamFull(make({ grid: grid("p2"), preview: true }), "A")).toBe(false);
  });
});

describe("dealTitle", () => {
  const teams = [{ id: "A", captainId: "cap" }, { id: "B" }, { id: "C", captainId: "ghost" }];
  it("names the captain", () => {
    expect(dealTitle(make({ teams }), "A")).toBe("Package deal with Casey Brooks");
  });
  it("falls back when there is no captain, unknown captain, or no team", () => {
    expect(dealTitle(make({ teams }), "B")).toBe("Package deal");
    expect(dealTitle(make({ teams }), "C")).toBe("Package deal");
    expect(dealTitle(make({ teams }), undefined)).toBe("Package deal");
  });
});

describe("withPendingPick", () => {
  const setup = () => {
    const grid = [
      [cell(1, "A", { playerId: "p2" }), cell(2, "B", { onClock: true })],
      [cell(4, "A", { marker: "captain" as never }), cell(3, "B")],
      [cell(5, "A"), cell(6, "B")],
    ];
    return make({ grid, onClock: grid[0][1], available: ["p1", "p2"], made: 1 });
  };

  it("fills the on-the-clock cell as pending and puts the next empty cell on the clock", () => {
    const out = withPendingPick(setup(), "p1");
    const filled = out.board!.grid[0][1];
    expect(filled).toMatchObject({ overall: 2, playerId: "p1", onClock: false, pending: true });
    expect(out.board!.onClock).toMatchObject({ overall: 3, onClock: true });
    expect(out.board!.grid[1][1].onClock).toBe(true);
    expect(out.board!.made).toBe(2);
    expect(out.board!.recent[0]).toEqual(filled);
    expect(out.currentTeam).toEqual({ p1: "B" });
    expect(out.available).toEqual(["p2"]);
    expect(out.pickable).toEqual([]);
  });

  it("is not pending when saved", () => {
    expect(withPendingPick(setup(), "p1", true).board!.grid[0][1]).toMatchObject({ playerId: "p1", pending: false, onClock: false });
  });

  it("skips markers when choosing the next spot", () => {
    const grid = [[cell(1, "A", { onClock: true }), cell(2, "B", { marker: "deal" as never }), cell(3, "C")]];
    const out = withPendingPick(make({ grid, onClock: grid[0][0] }), "p1");
    expect(out.board!.onClock?.overall).toBe(3);
    expect(out.board!.grid[0][1].onClock).toBe(false);
  });

  it("puts nobody on the clock after the last cell", () => {
    const grid = [[cell(1, "A", { playerId: "p2" }), cell(2, "B", { onClock: true })]];
    const out = withPendingPick(make({ grid, onClock: grid[0][1] }), "p1");
    expect(out.board!.onClock).toBeNull();
    expect(out.board!.grid[0][1].playerId).toBe("p1");
  });

  it("does not mutate the input", () => {
    const d = setup();
    withPendingPick(d, "p1");
    expect(d.board!.grid[0][1].playerId).toBeNull();
    expect(d.board!.made).toBe(1);
    expect(d.available).toEqual(["p1", "p2"]);
  });

  it("returns the data unchanged with no board, no clock, or an already-filled slot", () => {
    const noBoard = make({ noBoard: true });
    expect(withPendingPick(noBoard, "p1")).toBe(noBoard);
    const noClock = make({ grid: [[cell(1, "A")]] });
    expect(withPendingPick(noClock, "p1")).toBe(noClock);
    const filledCell = cell(1, "A", { playerId: "p2", onClock: true });
    const filled = make({ grid: [[filledCell]], onClock: filledCell });
    expect(withPendingPick(filled, "p1")).toBe(filled);
  });
});

describe("statsOf", () => {
  it("summarises the player's history", () => {
    const p = player("p1", "Jordan Lee", [
      { season: "2025", round: 2, overall: 10, wasCaptain: false, partner: null },
      { season: "2024", round: 1, overall: 3, wasCaptain: true, partner: null },
      { season: "2023", round: 4, overall: 30, wasCaptain: false, partner: "p2" },
    ]);
    const s = statsOf(p)!;
    expect(s.count).toBe(3);
    expect(s.mostRecent).toMatchObject({ season: "2025", overall: 10, marker: null });
    expect(s.highest).toMatchObject({ season: "2024", overall: 3, marker: "captain" });
    expect(s.lowest).toMatchObject({ season: "2023", overall: 30, marker: "deal" });
  });

  it("is null with no usable history", () => {
    expect(statsOf(player("p1", "Jordan Lee"))).toBeNull();
    expect(statsOf(player("p1", "Jordan Lee", [{ season: "2025", round: null, overall: null, wasCaptain: false }]))).toBeNull();
  });
});
