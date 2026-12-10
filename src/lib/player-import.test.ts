import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";
import { exampleCsv, playersCsv, readPlayersCsv } from "./player-import";
import type { CustomField } from "./types";

/** Existing players from slugs (names derived from the slug) */
const existing = (...slugs: string[]) =>
  slugs.map((slug) => {
    const [first, ...rest] = slug.split("-");
    return { slug, first_name: first, last_name: rest.join(" ") };
  });

const fields: CustomField[] = [
  { id: "f-skill", league_id: "l", name: "Skill level", type: "choice", options: ["Beginner", "Advanced"], sort_order: 1 },
  { id: "f-height", league_id: "l", name: "Height", type: "number", options: [], sort_order: 2 },
  { id: "f-notes", league_id: "l", name: "Notes", type: "text", options: [], sort_order: 3 },
];

describe("csv", () => {
  it("handles quotes, commas, newlines, CRLF and Excel's BOM", () => {
    const text = '﻿name,notes\r\n"Smith, Jo","said ""hi""\nthen left"\r\n\r\nSam,ok';
    expect(parseCsv(text)).toEqual([
      ["name", "notes"],
      ["Smith, Jo", 'said "hi"\nthen left'],
      ["Sam", "ok"],
    ]);
  });

  it("round-trips", () => {
    const rows = [["a", 'b "c"', "d,e"], ["", "x\ny", "z"]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("readPlayersCsv", () => {
  it("adds new players with generated slugs and matches existing ones by slug", () => {
    const csv = [
      "slug,First Name,last_name,Email,Phone,skill level,HEIGHT,Notes",
      ",Mike,Smith,mike@x.com,555-0001,advanced,72,",
      ",Mike,Smith,,,,,",
      "jen-lee,,,,555-0002,Beginner,,setter",
    ].join("\n");
    const { players, errors, warnings } = readPlayersCsv(csv, fields, existing("mike-smith", "jen-lee"));
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(players.map((p) => [p.slug, p.isNew])).toEqual([
      ["mike-smith-2", true],
      ["mike-smith-3", true],
      ["jen-lee", false],
    ]);
    expect(players[0].field_values).toEqual({ "f-skill": "Advanced", "f-height": 72 });
    // Blank cells don't overwrite: Jen's update only carries the filled-in columns
    expect(players[2]).toMatchObject({ phone: "555-0002", field_values: { "f-skill": "Beginner", "f-notes": "setter" } });
    expect(players[2].first_name).toBeUndefined();
  });

  it("reports bad values with line numbers", () => {
    const csv = "first name,skill level,height,email\nAl,Expert,tall,not-an-email\n,Advanced,,";
    const { errors } = readPlayersCsv(csv, fields, []);
    expect(errors).toEqual([
      'Line 2: Skill level must be one of Beginner, Advanced; got "Expert".',
      'Line 2: Height should be a number, got "tall".',
      'Line 2: "not-an-email" doesn\'t look like an email address.',
      "Line 3: needs a first name or a slug.",
    ]);
  });

  it("warns about unknown columns and catches duplicate slugs", () => {
    const csv = "slug,first name,shoe size\nbo,Bo,12\nbo,Bo,13";
    const { warnings, errors } = readPlayersCsv(csv, fields, []);
    expect(warnings).toEqual(['Column "shoe size" doesn\'t match a player field, so it was skipped.']);
    expect(errors).toEqual(['Line 3: "bo" appears more than once in the file.']);
  });

  it("can't add an unknown slug without a name", () => {
    const { errors } = readPlayersCsv("slug,phone\nghost,555", fields, []);
    expect(errors[0]).toMatch(/no player has the slug "ghost"/);
  });

  it("needs a header with a name or slug", () => {
    expect(readPlayersCsv("email\na@b.co", fields, []).errors[0]).toMatch(/first name/);
    expect(readPlayersCsv("first name", fields, []).errors[0]).toMatch(/no player rows/);
  });
});

describe("example and export files import cleanly", () => {
  it("example CSV", () => {
    const result = readPlayersCsv(exampleCsv(fields), fields, []);
    expect(result.errors).toEqual([]);
    expect(result.players).toHaveLength(2);
  });

  it("export → import is a no-op update", () => {
    const csv = playersCsv(
      [{ slug: "jo", first_name: "Jo", last_name: "Park", email: "jo@x.com", phone: null, field_values: { "f-height": 70, "f-notes": "a, b" } }],
      fields,
    );
    const { players, errors } = readPlayersCsv(csv, fields, existing("jo"));
    expect(errors).toEqual([]);
    expect(players[0]).toMatchObject({ slug: "jo", isNew: false, first_name: "Jo", field_values: { "f-height": 70, "f-notes": "a, b" } });
  });
});

describe("possible duplicates", () => {
  const roster = [{ slug: "caitlin-jones", first_name: "Caitlin", last_name: "Jones" }];

  it("flags new rows that look like existing players", () => {
    const { players } = readPlayersCsv("first name,last name\nCait,Jones\nBo,Diaz", fields, roster);
    expect(players[0].possibleMatches.map((m) => m.slug)).toEqual(["caitlin-jones"]);
    expect(players[1].possibleMatches).toEqual([]);
  });

  it("'same person' turns the row into an update of that player", () => {
    const { players, errors } = readPlayersCsv("first name,last name,height\nCait,Jones,68", fields, roster, { 2: "caitlin-jones" });
    expect(errors).toEqual([]);
    expect(players[0]).toMatchObject({ slug: "caitlin-jones", isNew: false, field_values: { "f-height": 68 }, possibleMatches: [] });
  });

  it("'new person' keeps it new and stops asking", () => {
    const { players } = readPlayersCsv("first name,last name\nCait,Jones", fields, roster, { 2: "" });
    expect(players[0]).toMatchObject({ slug: "cait-jones", isNew: true, possibleMatches: [] });
  });

  it("two rows can't both be the same existing player", () => {
    const { errors } = readPlayersCsv("first name,last name\nCait,Jones\nCaity,Jones", fields, roster, {
      2: "caitlin-jones",
      3: "caitlin-jones",
    });
    expect(errors).toEqual(["Line 3: another row is already updating caitlin-jones."]);
  });
});
