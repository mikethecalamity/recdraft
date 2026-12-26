import { describe, expect, it } from "vitest";
import { allRows, PAGE } from "./all-rows";

/** A table of `n` rows that, like the database, never returns more than a page */
function table(n: number) {
  const asked: number[] = [];
  const read = (from: number, to: number) => {
    asked.push(from);
    const rows = Array.from({ length: n }, (_, i) => i).slice(from, Math.min(to + 1, from + PAGE));
    return Promise.resolve({ data: rows, error: null });
  };
  return { asked, read };
}

describe("allRows", () => {
  it("gets every row past the first page, each once", async () => {
    const t = table(PAGE * 2 + 5);
    const { data } = await allRows(t.read);
    expect(data).toEqual(Array.from({ length: PAGE * 2 + 5 }, (_, i) => i));
    expect(t.asked).toEqual([0, PAGE, PAGE * 2]);
  });
  it("asks once when everything fits", async () => {
    const t = table(PAGE - 1);
    expect((await allRows(t.read)).data).toHaveLength(PAGE - 1);
    expect(t.asked).toEqual([0]);
  });
  it("stops at exactly a full page", async () => {
    expect((await allRows(table(PAGE).read)).data).toHaveLength(PAGE);
  });
  it("stops at the most asked for", async () => {
    expect((await allRows(table(PAGE * 9).read, PAGE * 2)).data).toHaveLength(PAGE * 2);
  });
  it("returns the error, not half the rows", async () => {
    const read = (from: number) =>
      Promise.resolve(from ? { data: null, error: "down" } : { data: Array<number>(PAGE).fill(1), error: null });
    expect(await allRows(read)).toEqual({ data: null, error: "down" });
  });
});
