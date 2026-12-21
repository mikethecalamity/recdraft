import { describe, expect, it } from "vitest";
import { escapeHtml, monthField, oneOf, roundLabel, roundOk } from "./season-logic";

const ERR = { error: "Pick both a month and a year." };
const MONTH_ERR = { error: "Month must be 1–12." };

const form = (fields: Record<string, string>): FormData => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

describe("monthField", () => {
  it("refuses a month outside 1-12", () => {
    for (const m of ["0", "13", "-1", "9.5"]) expect(monthField(form({ start_month: m, start_year: "2026" }), "start")).toEqual(MONTH_ERR);
    expect(monthField(form({ start_month: "13" }), "start")).toEqual(MONTH_ERR);
  });
  it("returns a first-of-month date, zero-padding the month", () => {
    expect(monthField(form({ start_month: "9", start_year: "2026" }), "start")).toEqual({ date: "2026-09-01" });
    expect(monthField(form({ start_month: "12", start_year: "2026" }), "start")).toEqual({ date: "2026-12-01" });
  });

  it("returns null when both are blank or absent", () => {
    expect(monthField(form({}), "start")).toEqual({ date: null });
    expect(monthField(form({ start_month: "", start_year: "" }), "start")).toEqual({ date: null });
    expect(monthField(form({ start_month: "", start_year: "   " }), "start")).toEqual({ date: null });
  });

  it("only reads fields with the given name prefix", () => {
    const fd = form({ end_month: "3", end_year: "2027" });
    expect(monthField(fd, "start")).toEqual({ date: null });
    expect(monthField(fd, "end")).toEqual({ date: "2027-03-01" });
  });

  it("errors on month only or year only", () => {
    expect(monthField(form({ start_month: "9" }), "start")).toEqual(ERR);
    expect(monthField(form({ start_month: "9", start_year: "" }), "start")).toEqual(ERR);
    expect(monthField(form({ start_year: "2026" }), "start")).toEqual(ERR);
    expect(monthField(form({ start_month: "", start_year: "2026" }), "start")).toEqual(ERR);
  });

  it("errors on a non-integer or non-numeric year", () => {
    expect(monthField(form({ start_month: "9", start_year: "2026.5" }), "start")).toEqual(ERR);
    expect(monthField(form({ start_month: "9", start_year: "abc" }), "start")).toEqual(ERR);
  });

  it("enforces year bounds 1990..2100", () => {
    expect(monthField(form({ start_month: "1", start_year: "1989" }), "start")).toEqual(ERR);
    expect(monthField(form({ start_month: "1", start_year: "1990" }), "start")).toEqual({ date: "1990-01-01" });
    expect(monthField(form({ start_month: "1", start_year: "2100" }), "start")).toEqual({ date: "2100-01-01" });
    expect(monthField(form({ start_month: "1", start_year: "2101" }), "start")).toEqual(ERR);
  });

  it("trims whitespace around the year", () => {
    expect(monthField(form({ start_month: "6", start_year: "  2026  " }), "start")).toEqual({ date: "2026-06-01" });
  });
});

describe("oneOf", () => {
  const allowed = ["a", "b"];
  it("returns the value when allowed", () => {
    expect(oneOf("b", allowed, "a")).toBe("b");
  });
  it("returns the fallback otherwise, including non-strings", () => {
    expect(oneOf("z", allowed, "a")).toBe("a");
    expect(oneOf("", allowed, "b")).toBe("b");
    expect(oneOf(null, allowed, "a")).toBe("a");
    expect(oneOf(undefined, allowed, "a")).toBe("a");
    expect(oneOf(1, allowed, "a")).toBe("a");
    expect(oneOf("a", [], "b")).toBe("b");
  });
});

describe("roundOk", () => {
  it("accepts null", () => {
    expect(roundOk(null, 5)).toBe(true);
    expect(roundOk(null, 0)).toBe(true);
  });
  it("accepts integers 1..rounds", () => {
    expect(roundOk(1, 5)).toBe(true);
    expect(roundOk(3, 5)).toBe(true);
    expect(roundOk(5, 5)).toBe(true);
  });
  it("rejects out of range and non-integers", () => {
    expect(roundOk(0, 5)).toBe(false);
    expect(roundOk(6, 5)).toBe(false);
    expect(roundOk(-1, 5)).toBe(false);
    expect(roundOk(1.5, 5)).toBe(false);
    expect(roundOk(NaN, 5)).toBe(false);
    expect(roundOk(1, 0)).toBe(false);
  });
});

describe("roundLabel", () => {
  it("labels a round", () => {
    expect(roundLabel(3)).toBe("Round 3");
  });
  it("says No round for null or 0", () => {
    expect(roundLabel(null)).toBe("No round");
    expect(roundLabel(0)).toBe("No round");
  });
});

describe("escapeHtml", () => {
  it("escapes & < > and double quotes", () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&lt;/a&gt;");
  });
  it("does not double-handle ampersands in one pass", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });
  it("leaves apostrophes and plain text alone", () => {
    expect(escapeHtml("O'Brien's team")).toBe("O'Brien's team");
    expect(escapeHtml("")).toBe("");
  });
});
