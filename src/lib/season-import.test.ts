import { describe, expect, it } from "vitest";
import { exampleSeasonCsv, readSeasonCsv, resolveNames, seasonCsv, splitName } from "./season-import";

const POS = ["Hitter", "Setter"];

/** Build a draft: teams in round-1 order, `order(round)` gives each round's team order. */
function draft(
  teams: string[],
  rounds: number,
  order: (round: number) => string[],
  opts: { captainRound?: (team: string) => number } = {},
) {
  const lines = ["Pick,Team,Player,Position,Captain,Package deal"];
  let pick = 1;
  for (let r = 1; r <= rounds; r++) {
    for (const t of order(r)) {
      const captain = (opts.captainRound?.(t) ?? 1) === r;
      // Last two rounds are setters, the rest hitters: 2 setters per team
      lines.push(`${pick},${t},${t} R${r},${r > rounds - 2 ? "Setter" : "Hitter"},${captain ? "Captain" : ""},`);
      pick++;
    }
  }
  return lines.join("\n");
}

const T = ["Fuzzy Dice (Jordan)", "99 Problems (Riley)", "Passing Dimes (Morgan)", "Rip It (Drew)"];
const fwd = () => T;
const back = () => [...T].reverse();

describe("readSeasonCsv: working out the settings", () => {
  it("snake draft, 4 teams × 7 rounds, last round reversed", () => {
    const csv = draft(T, 7, (r) => (r === 7 ? back() : r % 2 ? fwd() : back()));
    const result = readSeasonCsv(csv, POS);
    expect(result.errors).toEqual([]);
    expect(result.settings).toEqual({
      teamCount: 4,
      rounds: 7,
      format: "snake",
      reverseFinalRound: true,
      captainOnTeam: true,
      positionsEnabled: true,
      positionCounts: { Hitter: 5, Setter: 2 },
    });
    expect(result.teams).toEqual(T);
    expect(result.rows.find((r) => r.pick === 12)).toMatchObject({ round: 3 });
  });

  it("snake without a reversed last round", () => {
    const result = readSeasonCsv(
      draft(T, 7, (r) => (r % 2 ? fwd() : back())),
      POS,
    );
    expect(result.settings).toMatchObject({ format: "snake", reverseFinalRound: false });
  });

  it("linear, with and without the last round reversed", () => {
    expect(readSeasonCsv(draft(T, 4, fwd), POS).settings).toMatchObject({ format: "linear", reverseFinalRound: false });
    expect(
      readSeasonCsv(
        draft(T, 4, (r) => (r === 4 ? back() : fwd())),
        POS,
      ).settings,
    ).toMatchObject({
      format: "linear",
      reverseFinalRound: true,
    });
  });

  it("reads your example's columns, including captains and package deals", () => {
    const csv = [
      "Pick,Team,Player,Position,Captain,Package deal",
      "1,A,Ann One,Setter,Captain,",
      "2,B,Bo Two,Setter,,",
      "3,B,Cy Three,Hitter,Captain,Dee Four",
      "4,A,Dee Four,Hitter,,",
    ].join("\r\n");
    const result = readSeasonCsv(csv, POS);
    expect(result.errors).toEqual([]);
    expect(result.links).toEqual([["Cy Three", "Dee Four"]]);
    expect(result.rows.filter((r) => r.captain).map((r) => r.player)).toEqual(["Ann One", "Cy Three"]);
  });

  it("more than one package deal for a player, separated by ;", () => {
    const csv = [
      "Pick,Team,Player,Position,Captain,Package deal",
      "1,A,Ann One,Setter,Captain,Dee Four; Bo Two",
      "2,B,Bo Two,Setter,Captain,Ann One",
      "3,B,Cy Three,Hitter,,",
      "4,A,Dee Four,Hitter,,",
    ].join("\r\n");
    const result = readSeasonCsv(csv, POS);
    expect(result.errors).toEqual([]);
    expect(result.links).toEqual([
      ["Ann One", "Dee Four"],
      ["Ann One", "Bo Two"],
    ]);
  });
});

describe("readSeasonCsv: flags problems", () => {
  it("teams with different position counts", () => {
    const csv = draft(T, 4, (r) => (r % 2 ? fwd() : back())).replace(/(\d+,Rip It \(Drew\),Rip It \(Drew\) R1,)Hitter/, "$1Setter");
    expect(readSeasonCsv(csv, POS).errors[0]).toMatch(/Teams don't have the same positions: .*Rip It \(Drew\) \(1 Hitter, 3 Setter\)/);
  });

  it("missing or extra captains", () => {
    const none = draft(T, 2, (r) => (r % 2 ? fwd() : back()), { captainRound: (t) => (t === T[1] ? 99 : 1) });
    expect(readSeasonCsv(none, POS).errors).toContain("99 Problems (Riley) has no captain marked.");
    const two = draft(T, 2, (r) => (r % 2 ? fwd() : back())).replace(/(Fuzzy Dice \(Jordan\) R2,Setter,)/, "$1Captain");
    expect(readSeasonCsv(two, POS).errors.join(" ")).toMatch(/Fuzzy Dice \(Jordan\) has 2 captains marked/);
  });

  it("positions the league doesn't have", () => {
    const csv = draft(T, 2, (r) => (r % 2 ? fwd() : back())).replace(/Setter/g, "Libero");
    expect(readSeasonCsv(csv, POS).errors.join(" ")).toMatch(/"Libero" isn't in League settings/);
  });

  it("gaps, repeats, uneven teams and scrambled rounds", () => {
    expect(readSeasonCsv("Pick,Team,Player\n1,A,X\n3,B,Y", POS).errors).toContain("Pick 2 is missing.");
    expect(readSeasonCsv("Pick,Team,Player\n1,A,X\n2,B,Y\n3,A,Z", POS).errors.join(" ")).toMatch(/can't be split evenly/);
    const scrambled = "Pick,Team,Player\n1,A,a1\n2,B,b1\n3,C,c1\n4,B,b2\n5,A,a2\n6,C,c2";
    expect(readSeasonCsv(scrambled, POS).errors.join(" ")).toMatch(/Round 2's order doesn't match round 1/);
  });

  it("players listed twice and unknown partners", () => {
    expect(readSeasonCsv("Pick,Team,Player\n1,A,Jo Park\n2,B,jo park", POS).errors[0]).toMatch(/Jo Park is listed twice/);
    const csv = "Pick,Team,Player,Captain,Package deal\n1,A,X Y,Captain,Nobody Here\n2,B,Z W,Captain,";
    expect(readSeasonCsv(csv, []).errors[0]).toMatch(/partner "Nobody Here" isn't in this file/);
  });

  it("needs the Pick, Team and Player columns", () => {
    expect(readSeasonCsv("Team,Player\nA,X", POS).errors[0]).toMatch(/"Pick" column/);
  });
});

describe("resolveNames", () => {
  const league = [
    { slug: "brianna-rivers", first_name: "Brianna", last_name: "Rivers" },
    { slug: "jamie-ortiz", first_name: "Jamie", last_name: "Ortiz" },
  ];
  it("links identical names, asks about nicknames, and leaves the rest as new", () => {
    const rows = ["JAMIE ORTIZ", "Bria Rivers", "Brand New"].map((player, i) => ({
      line: i + 2,
      pick: i + 1,
      team: "A",
      player,
      position: "",
      captain: false,
      partner: "",
      round: 1,
    }));
    const r = resolveNames(rows, league);
    expect(r[0]).toMatchObject({ exact: "jamie-ortiz", matches: [] });
    expect(r[1].matches.map((m) => m.slug)).toEqual(["brianna-rivers"]);
    expect(r[2].exact).toBeUndefined();
    expect(r[2].matches).toEqual([]);
  });
});

describe("export round trip", () => {
  it("an exported season imports back with the same settings", () => {
    const csv = draft(T, 7, (r) => (r === 7 ? back() : r % 2 ? fwd() : back()));
    const read = readSeasonCsv(csv, POS);
    const again = readSeasonCsv(
      seasonCsv(
        read.rows.map((r) => ({ pick: r.pick, team: r.team, player: r.player, position: r.position, captain: r.captain, partner: "" })),
      ),
      POS,
    );
    expect(again.settings).toEqual(read.settings);
  });

  it("splits names into first and last", () => {
    expect(splitName("  Mary  Jo   Smith ")).toEqual({ first: "Mary", last: "Jo Smith" });
    expect(splitName("Cher")).toEqual({ first: "Cher", last: "" });
  });
});

describe("example season CSV", () => {
  it("imports cleanly with the league's positions", () => {
    const r = readSeasonCsv(exampleSeasonCsv(["Setter", "Hitter"]), ["Setter", "Hitter"]);
    expect(r.errors).toEqual([]);
    expect(r.settings?.teamCount).toBe(4);
    expect(r.settings?.rounds).toBe(4);
    expect(r.settings?.format).toBe("snake");
    expect(r.links).toHaveLength(1);
  });
  it("works without positions", () => {
    expect(readSeasonCsv(exampleSeasonCsv([]), []).errors).toEqual([]);
  });
});
