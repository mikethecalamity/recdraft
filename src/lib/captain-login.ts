/**
 * Captains log in with their captain link, as their player record's email. Captains
 * without an email get a stand-in login address instead (nothing is ever sent to it:
 * the players.recdraft.app subdomain receives no mail).
 */
export const STAND_IN_DOMAIN = "players.recdraft.app";

export const standInEmail = (playerId: string) => `player-${playerId}@${STAND_IN_DOMAIN}`;

/** The login email for a captain: their own, or the stand-in. */
export const captainLoginEmail = (playerId: string, email: string | null | undefined) =>
  email?.trim().toLowerCase() || standInEmail(playerId);
