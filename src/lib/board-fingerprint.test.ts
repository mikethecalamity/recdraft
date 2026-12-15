import { describe, expect, it } from "vitest";
import { boardFingerprint } from "./board-fingerprint";

const season = { status: "drafting", clock_deadline: null, clock_paused_ms: null, pending_deal: null, archived_at: null, pick_seconds: 90 };
const teams = [
  { id: "b", name: null, captain_player_id: "cb", draft_slot: 2 },
  { id: "a", name: "Aces", captain_player_id: "ca", draft_slot: 1 },
];

describe("boardFingerprint", () => {
  it("doesn't care about row order", () => {
    const picks = [
      { overall: 3, player_id: "p3", current_team_id: "a" },
      { overall: 4, player_id: "p4", current_team_id: "b" },
    ];
    expect(boardFingerprint(season, picks, teams)).toBe(boardFingerprint(season, [...picks].reverse(), [...teams].reverse()));
  });
  it("changes with a pick, the clock or a team name", () => {
    const base = boardFingerprint(season, [], teams);
    expect(boardFingerprint(season, [{ overall: 3, player_id: "p3", current_team_id: "a" }], teams)).not.toBe(base);
    expect(boardFingerprint({ ...season, clock_deadline: "2026-12-15T10:00:00Z" }, [], teams)).not.toBe(base);
    expect(boardFingerprint(season, [], [{ ...teams[0], name: "Bees" }, teams[1]])).not.toBe(base);
    // A default name ("") is the same as none
    expect(boardFingerprint(season, [], [{ ...teams[0], name: "" }, teams[1]])).toBe(base);
  });
});
