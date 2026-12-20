import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditorPlayer } from "../components/board-editor";
import type { Placement } from "./board-edit";
import {
  filledSpots,
  isFull,
  picksWithOverall,
  picksFrom,
  placementFor,
  randomOrder,
  shuffled,
  sortNote,
  sortPlayers,
} from "./mock-editor-logic";
import type { SortData } from "./sort-data";

afterEach(() => vi.restoreAllMocks());

const ep = (name: string, extra: Partial<EditorPlayer> = {}): EditorPlayer => ({ name, ...extra });

const players: Record<string, EditorPlayer> = {
  a: ep("Casey Brooks"),
  b: ep("Jordan Lee"),
  c: ep("Riley Stone"),
};

describe("placementFor", () => {
  it("puts everyone in Undrafted with no picks or locked", () => {
    expect(placementFor(["T1", "T2"], [], players, [])).toEqual({ a: null, b: null, c: null });
  });

  it("places locked players and picks by team index and round", () => {
    const got = placementFor(["T1", "T2"], [{ teamId: "T2", round: 2, playerId: "b" }], players, [
      { teamId: "T2", round: 1, playerId: "a" },
    ]);
    expect(got).toEqual({ a: { team: 1, round: 1 }, b: { team: 1, round: 2 }, c: null });
  });

  it("ignores picks for unknown players or teams not in the order", () => {
    const got = placementFor(
      ["T1"],
      [
        { teamId: "T1", round: 1, playerId: "zzz" },
        { teamId: "TX", round: 1, playerId: "b" },
      ],
      players,
      [],
    );
    expect(got).toEqual({ a: null, b: null, c: null });
  });

  it("lets a pick override a locked spot for the same player (picks apply last)", () => {
    const got = placementFor(["T1", "T2"], [{ teamId: "T2", round: 3, playerId: "a" }], players, [
      { teamId: "T1", round: 1, playerId: "a" },
    ]);
    expect(got.a).toEqual({ team: 1, round: 3 });
  });
});

describe("picksFrom", () => {
  it("turns placed, non-locked players back into picks", () => {
    const placement: Placement = { a: { team: 0, round: 1 }, b: { team: 1, round: 2 }, c: null };
    expect(picksFrom(["T1", "T2"], placement, [])).toEqual([
      { teamId: "T1", round: 1, playerId: "a" },
      { teamId: "T2", round: 2, playerId: "b" },
    ]);
  });

  it("leaves out locked players and Undrafted", () => {
    const placement: Placement = { a: { team: 0, round: 1 }, b: { team: 1, round: 2 }, c: null };
    expect(picksFrom(["T1", "T2"], placement, [{ teamId: "T1", round: 1, playerId: "a" }])).toEqual([
      { teamId: "T2", round: 2, playerId: "b" },
    ]);
  });

  it("is empty for an empty placement", () => {
    expect(picksFrom([], {}, [])).toEqual([]);
  });

  it("round-trips with placementFor", () => {
    const picks = [{ teamId: "T2", round: 1, playerId: "c" }];
    expect(picksFrom(["T1", "T2"], placementFor(["T1", "T2"], picks, players, []), [])).toEqual(picks);
  });
});

describe("filledSpots", () => {
  it("lists each filled spot once and skips Undrafted", () => {
    const spots = filledSpots({ a: { team: 0, round: 1 }, b: { team: 0, round: 1 }, c: { team: 1, round: 2 }, d: null });
    expect(spots.size).toBe(2);
  });
});

describe("picksWithOverall", () => {
  it("adds each pick's overall number, 0 for an unknown slot", () => {
    const slots = [{ teamId: "T1", round: 1, overall: 1 }] as Parameters<typeof picksWithOverall>[0];
    const placement = { a: { team: 0, round: 1 }, b: { team: 1, round: 1 } };
    expect(picksWithOverall(slots, ["T1", "T2"], placement, [])).toEqual([
      { teamId: "T1", round: 1, playerId: "a", overall: 1 },
      { teamId: "T2", round: 1, playerId: "b", overall: 0 },
    ]);
  });
});

describe("isFull", () => {
  it("is true once distinct filled spots reach the count", () => {
    expect(isFull({ a: { team: 0, round: 1 }, b: { team: 1, round: 1 } }, 2)).toBe(true);
    expect(isFull({ a: { team: 0, round: 1 }, b: { team: 1, round: 1 }, c: null }, 3)).toBe(false);
  });

  it("counts a spot once even if two players share it", () => {
    expect(isFull({ a: { team: 0, round: 1 }, b: { team: 0, round: 1 } }, 2)).toBe(false);
  });

  it("ignores Undrafted, and zero spots is always full", () => {
    expect(isFull({ a: null }, 1)).toBe(false);
    expect(isFull({}, 0)).toBe(true);
  });
});

describe("sortPlayers", () => {
  const data: SortData = {
    pickHistory: true,
    avg: { a: 5, b: 2 },
    xrank: { a: 9, c: 1 },
    fields: [
      { id: "ht", name: "Height", type: "number" },
      { id: "club", name: "Club", type: "text" },
    ],
    values: {
      a: { ht: "60", club: "Club 10" },
      b: { ht: "72", club: "Club 2" },
      c: {},
    },
  };
  const ids = ["a", "b", "c"];

  it("sorts by position note, missing last", () => {
    const ps = { a: ep("Casey Brooks", { note: "QB" }), b: ep("Jordan Lee"), c: ep("Riley Stone", { note: "CB" }) };
    expect(sortPlayers(ids, ps, "position")).toEqual(["c", "a", "b"]);
  });

  it("sorts by first name and by last name", () => {
    const ps = { a: ep("Zed Adams"), b: ep("Amy Young"), c: ep("Max Baker") };
    expect(sortPlayers(ids, ps, "first")).toEqual(["b", "c", "a"]);
    expect(sortPlayers(ids, ps, "last")).toEqual(["a", "c", "b"]);
  });

  it("sorts by avg and xrank with missing last", () => {
    expect(sortPlayers(ids, players, "avg", data)).toEqual(["b", "a", "c"]);
    expect(sortPlayers(ids, players, "xrank", data)).toEqual(["c", "a", "b"]);
  });

  it("falls back to name when avg or xrank is absent for everyone (Infinity - Infinity is NaN)", () => {
    expect(sortPlayers(["c", "a", "b"], players, "avg")).toEqual(["a", "b", "c"]);
  });

  it("sorts number fields high to low, blanks last", () => {
    expect(sortPlayers(ids, players, "field:ht", data)).toEqual(["b", "a", "c"]);
  });

  it("sorts text fields in natural order, blanks last", () => {
    expect(sortPlayers(ids, players, "field:club", data)).toEqual(["b", "a", "c"]);
  });

  it("breaks ties by sortKey, else name", () => {
    const ps = { a: ep("Casey Brooks", { sortKey: "z" }), b: ep("Jordan Lee", { sortKey: "a" }), c: ep("Riley Stone") };
    expect(sortPlayers(ids, ps, "avg", { ...data, avg: {} })).toEqual(["b", "c", "a"]);
  });

  it("falls back to name for an unknown sort or field", () => {
    expect(sortPlayers(["c", "b", "a"], players, "nope", data)).toEqual(["a", "b", "c"]);
    expect(sortPlayers(["c", "b", "a"], players, "field:missing", data)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the input and handles empty", () => {
    const input = ["c", "b", "a"];
    sortPlayers(input, players, "first");
    expect(input).toEqual(["c", "b", "a"]);
    expect(sortPlayers([], players, "first")).toEqual([]);
  });
});

describe("sortNote", () => {
  const data: SortData = {
    pickHistory: true,
    avg: { a: 3 },
    xrank: { b: 2 },
    fields: [{ id: "ht", name: "Height", type: "number" }],
    values: { a: { ht: "72" } },
  };

  it("shows avg and xRank, or ?? when missing", () => {
    expect(sortNote("a", "avg", data)).toBe("avg #3");
    expect(sortNote("b", "avg", data)).toBe("??");
    expect(sortNote("b", "xrank", data)).toBe("xRank #2");
    expect(sortNote("a", "xrank", data)).toBe("??");
  });

  it("shows a field value or ??", () => {
    expect(sortNote("a", "field:ht", data)).toBe("Height: 72");
    expect(sortNote("b", "field:ht", data)).toBe("Height: ??");
  });

  it("is undefined for other sorts, unknown fields, or no data", () => {
    expect(sortNote("a", "first", data)).toBeUndefined();
    expect(sortNote("a", "field:nope", data)).toBeUndefined();
    expect(sortNote("a", "avg")).toBeUndefined();
  });
});

describe("randomOrder", () => {
  it("returns every team once", () => {
    const got = randomOrder([{ id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }]);
    expect([...got].sort()).toEqual(["A", "B", "C", "D"]);
  });

  it("respects pick limits", () => {
    for (let i = 0; i < 20; i++) {
      const got = randomOrder([{ id: "A" }, { id: "B", min: 1, max: 1 }, { id: "C", min: 3, max: 3 }, { id: "D" }]);
      expect(got[0]).toBe("B");
      expect(got[2]).toBe("C");
    }
  });

  it("still returns everyone when the limits can't all fit", () => {
    const got = randomOrder([
      { id: "A", min: 1, max: 1 },
      { id: "B", min: 1, max: 1 },
    ]);
    expect([...got].sort()).toEqual(["A", "B"]);
  });

  it("handles no teams", () => {
    expect(randomOrder([])).toEqual([]);
  });
});

describe("shuffled", () => {
  it("returns the same items in a new array without touching the input", () => {
    const input = [1, 2, 3, 4, 5];
    const got = shuffled(input);
    expect(got).not.toBe(input);
    expect([...got].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });

  it("is deterministic with a stubbed Math.random", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(shuffled([1, 2, 3])).toEqual([2, 3, 1]);
  });

  it("handles empty and single-item lists", () => {
    expect(shuffled([])).toEqual([]);
    expect(shuffled(["x"])).toEqual(["x"]);
  });
});
