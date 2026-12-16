import { currentSlot } from "./order";
import { canTeamTake, dealGroup, draftedPlayerIds } from "./rules";
import type { Id, Pick, SeasonSetup, Slot } from "./types";

/**
 * The player a team would take if it went straight down `ranking` (best first): the first one it's
 * allowed to take, by the real draft's rules (roster room, position limits, room for package-deal
 * partners). null when nobody on the list fits.
 */
export function rankPick(setup: SeasonSetup, picks: Pick[], teamId: Id, ranking: Id[]): Id | null {
  const drafted = draftedPlayerIds(setup, picks);
  for (const id of ranking) {
    if (drafted.has(id)) continue;
    if (canTeamTake(setup, picks, teamId, id).ok) return id;
  }
  return null;
}

/**
 * Plays the draft forward as if every team takes the best-ranked player it can use, pick by pick,
 * until `stop` says so (e.g. a given team is on the clock) or the draft is done. Package-deal
 * partners go into their team's next open spots right away, like an admin placing them.
 * Returns the picks it made, in order (partners have dealOf set).
 */
export function simulateByRank(
  setup: SeasonSetup,
  order: Slot[],
  picks: Pick[],
  ranking: Id[],
  stop: (slot: Slot) => boolean = () => false,
): Pick[] {
  const added: Pick[] = [];
  let current = [...picks];
  for (let guard = 0; guard < order.length; guard++) {
    const slot = currentSlot(order, current);
    if (!slot || stop(slot)) break;
    const playerId = rankPick(setup, current, slot.teamId, ranking);
    if (!playerId) break;
    const pick: Pick = { overall: slot.overall, round: slot.round, teamId: slot.teamId, playerId };
    current = [...current, pick];
    added.push(pick);
    // Partners: the team's next open spots
    const drafted = draftedPlayerIds(setup, current);
    const partners = dealGroup(setup, playerId).filter((id) => !drafted.has(id));
    if (partners.length) {
      const made = new Set(current.map((p) => p.overall));
      const open = order.filter((s) => s.teamId === slot.teamId && s.lockedPlayerId == null && !made.has(s.overall));
      const placed = partners
        .slice(0, open.length)
        .map((id, i) => ({ overall: open[i].overall, round: open[i].round, teamId: slot.teamId, playerId: id, dealOf: slot.overall }));
      current = [...current, ...placed];
      added.push(...placed);
    }
  }
  return added;
}

/**
 * Who a team would likely get at each of its upcoming picks if everyone drafts by `ranking`
 * (the team itself included): its pick numbers and the player expected there, in pick order.
 */
export function expectedPicks(
  setup: SeasonSetup,
  order: Slot[],
  picks: Pick[],
  ranking: Id[],
  teamId: Id,
): { overall: number; round: number; playerId: Id }[] {
  return simulateByRank(setup, order, picks, ranking)
    .filter((p) => p.teamId === teamId && p.dealOf == null)
    .map((p) => ({ overall: p.overall, round: p.round, playerId: p.playerId }));
}
