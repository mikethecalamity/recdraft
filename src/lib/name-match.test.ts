import { describe, expect, it } from "vitest";
import { editDistance, findNameMatches, type NamedPlayer } from "./name-match";

const roster: NamedPlayer[] = [
  { slug: "caitlin-jones", first_name: "Caitlin", last_name: "Jones" },
  { slug: "michael-smith", first_name: "Michael", last_name: "Smith" },
  { slug: "elizabeth-park", first_name: "Elizabeth", last_name: "Park" },
  { slug: "jo-kim", first_name: "Jo", last_name: "Kim" },
  { slug: "sam-ortiz", first_name: "Sam", last_name: "Ortiz" },
  { slug: "jose-garcia", first_name: "José", last_name: "García" },
  { slug: "cher", first_name: "Cher", last_name: "" },
];

const match = (first: string, last: string) => findNameMatches(first, last, roster).map((m) => [m.slug, m.reason]);

describe("findNameMatches", () => {
  it("catches shortened first names", () => {
    expect(match("Cait", "Jones")).toEqual([["caitlin-jones", "short for"]]);
  });

  it("catches nicknames in both directions", () => {
    expect(match("Mike", "Smith")).toEqual([["michael-smith", "nickname"]]);
    expect(match("Liz", "Park")).toEqual([["elizabeth-park", "nickname"]]);
  });

  it("catches typos in first and last names", () => {
    expect(match("Caitlyn", "Jones")).toEqual([["caitlin-jones", "similar spelling"]]);
    expect(match("Caitlin", "Jonse")).toEqual([["caitlin-jones", "similar spelling"]]);
  });

  it("ignores accents and case", () => {
    expect(match("jose", "GARCIA")).toEqual([["jose-garcia", "same name"]]);
  });

  it("doesn't match different people", () => {
    expect(match("Caitlin", "Brown")).toEqual([]);
    expect(match("Mark", "Smith")).toEqual([]);
    expect(match("Joe", "Kim")).toEqual([]); // short names need an exact match
    expect(match("Samantha", "Ortega")).toEqual([]);
  });

  it("handles missing last names", () => {
    expect(match("Cher", "")).toEqual([["cher", "same name"]]);
    expect(match("Caitlin", "")).toEqual([["caitlin-jones", "same name"]]);
    expect(match("Cait", "")).toEqual([]);
  });

  it("puts the best match first", () => {
    const two = [...roster, { slug: "cait-jones", first_name: "Cait", last_name: "Jones" }];
    expect(findNameMatches("Cait", "Jones", two).map((m) => m.slug)).toEqual(["cait-jones", "caitlin-jones"]);
  });
});

describe("editDistance", () => {
  it("counts insertions, deletions and substitutions", () => {
    expect(editDistance("caitlin", "caitlyn")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("", "abc")).toBe(3);
    expect(editDistance("jonse", "jones")).toBe(1);
  });
});
