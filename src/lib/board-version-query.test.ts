import { describe, expect, it } from "vitest";
import { boardVersionQuery } from "./board-version-query";

const S = "123e4567-e89b-12d3-a456-426614174000";
const NOW = 1_800_000_000_000;
const q = (s: string) => boardVersionQuery(new URLSearchParams(s), NOW);

describe("boardVersionQuery", () => {
  it("accepts a change time near now, with or without the follow-up", () => {
    expect(q(`season=${S}&at=${NOW - 5000}`)).toMatchObject({ season: S, cache: "at" });
    expect(q(`season=${S}&at=${NOW + 60_000}&n=2`)).toMatchObject({ season: S, cache: "at" });
  });
  it("accepts the safety-net bucket near now's", () => {
    const b = Math.floor(NOW / 10_000);
    expect(q(`season=${S}&b=${b}`)).toEqual({ season: S, cache: "b" });
    expect(q(`season=${S}&b=${b - 30}`)).not.toBeNull();
    expect(q(`season=${S}&b=${b + 30}`)).not.toBeNull();
  });
  it("rejects made-up values", () => {
    expect(q(`season=${S}&at=1`)).toBeNull();
    expect(q(`season=${S}&at=${NOW - 16 * 60_000}`)).toBeNull();
    expect(q(`season=${S}&at=${NOW + 16 * 60_000}`)).toBeNull();
    expect(q(`season=${S}&at=${NOW}.5`)).toBeNull();
    expect(q(`season=${S}&at=${NOW}&n=3`)).toBeNull();
    expect(q(`season=${S}&b=${Math.floor(NOW / 10_000) + 31}`)).toBeNull();
    expect(q(`season=${S}&b=${Math.floor(NOW / 10_000)}&n=2`)).toBeNull();
    expect(q(`season=${S}`)).toBeNull();
    expect(q(`season=${S}&at=${NOW}&b=1`)).toBeNull();
    expect(q(`season=${S}&at=${NOW}&at=${NOW + 1}`)).toBeNull();
    expect(q(`season=nope&at=${NOW}`)).toBeNull();
    expect(q(`at=${NOW}`)).toBeNull();
    expect(q(`season=${S}&at=${NOW}&x=1`)).toBeNull();
  });
  it("accepts only one spelling of each value", () => {
    expect(q(`season=${S.toUpperCase()}&at=${NOW}`)).toBeNull();
    expect(q(`season=${S}&at=0${NOW}`)).toBeNull();
    expect(q(`season=${S}&b=0${Math.floor(NOW / 10_000)}`)).toBeNull();
  });
  it("refuses a change time more than a minute in the future", () => {
    expect(q(`season=${S}&at=${NOW + 61_000}`)).toBeNull();
  });
});
