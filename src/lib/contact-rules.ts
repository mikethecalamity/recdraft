/**
 * What contact info a league needs (League settings → Contact info): players need it to be checked
 * into a season, captains before the draft starts. Phone on and email off unless changed.
 */
export interface ContactRules {
  playerPhone: boolean;
  playerEmail: boolean;
  captainPhone: boolean;
  captainEmail: boolean;
}

type LeagueLike = {
  require_player_phone?: boolean | null;
  require_player_email?: boolean | null;
  require_captain_phone?: boolean | null;
  require_captain_email?: boolean | null;
};

export const contactRules = (l: LeagueLike): ContactRules => ({
  playerPhone: l.require_player_phone ?? true,
  playerEmail: l.require_player_email ?? false,
  captainPhone: l.require_captain_phone ?? true,
  captainEmail: l.require_captain_email ?? false,
});

/** What's missing for a player or captain: [] when they have everything the league needs */
export function missingContact(
  rules: ContactRules,
  who: "player" | "captain",
  c: { phone?: string | null; email?: string | null } | null | undefined,
): ("phone number" | "email")[] {
  const phone = who === "player" ? rules.playerPhone : rules.captainPhone;
  const email = who === "player" ? rules.playerEmail : rules.captainEmail;
  return [...(phone && !c?.phone?.trim() ? (["phone number"] as const) : []), ...(email && !c?.email?.trim() ? (["email"] as const) : [])];
}

/** "a phone number", "an email", "a phone number and email" */
export const needsText = (missing: string[]) =>
  missing.length === 2 ? "a phone number and email" : missing[0] === "email" ? "an email" : "a phone number";

export type ContactShown = "phone" | "email" | "both";

/** Which contact info captains see (admins always see both) */
export const captainsSee = (l: { captains_see_contact?: string | null }): ContactShown =>
  l.captains_see_contact === "phone" || l.captains_see_contact === "email" ? l.captains_see_contact : "both";

/** A contact as a captain may see it under the league's setting */
export function forCaptain<T extends { phone: string | null; email: string | null }>(c: T, shown: ContactShown): T {
  return { ...c, phone: shown === "email" ? null : c.phone, email: shown === "phone" ? null : c.email };
}
