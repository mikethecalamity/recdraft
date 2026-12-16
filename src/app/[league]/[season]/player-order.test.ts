import { describe, expect, it } from "vitest";
import type { BoardData, BoardPlayer } from "../../../lib/board-data";
import { comparePlayers, sortChoices } from "./player-order";

const player = (id: string, name: string): BoardPlayer =>
  ({ id, name, firstName: name.split(" ")[0], sortKey: name.toLowerCase(), info: [], history: [] }) as unknown as BoardPlayer;
const data = {
  players: { a: player("a", "Avery Lane"), b: player("b", "Blake Moss"), c: player("c", "Casey Nash") },
  xrank: { a: 3, b: 1, c: 2 },
  fields: [],
  positions: [],
  pickHistory: true,
  mock: null,
} as unknown as BoardData;
const list = () => Object.values(data.players);

describe("player order", () => {
  it("My queue puts queued players first, in queue order, then everyone else by name", () => {
    const rank = (id: string) => ({ c: 1, b: 2 })[id as "b" | "c"] ?? null;
    expect(
      list()
        .sort(comparePlayers(data, "queue", new Map(), rank))
        .map((p) => p.id),
    ).toEqual(["c", "b", "a"]);
  });

  it("xRank orders by rank", () => {
    expect(
      list()
        .sort(comparePlayers(data, "xrank", new Map()))
        .map((p) => p.id),
    ).toEqual(["b", "c", "a"]);
  });

  it("offers My queue only where asked, and rank sorts only with pick history", () => {
    expect(sortChoices(data, { position: false, queue: true }).map((c) => c.value)).toEqual(["queue", "first", "last", "avg", "xrank"]);
    expect(sortChoices({ ...data, pickHistory: false }, { position: false, queue: false }).map((c) => c.value)).toEqual(["first", "last"]);
  });
});
