import { pickSecondsLabel } from "./clock";
import { captainsSee, contactRules } from "./contact-rules";
import { monthLabel, onOff } from "./setting-changes";
import { TRADE_APPROVAL_OPTIONS, tradeApprovalOf } from "./trade-approval";
import type { DraftSettingsRow, League, Season } from "./types";

// Settings as people see them on the settings pages, label → value, for "before → after" on Activity

const tradeLabel = (row: { trade_approval?: string | null }) =>
  TRADE_APPROVAL_OPTIONS.find((o) => o.value === tradeApprovalOf(row))?.label ?? "";

function draftRules(r: DraftSettingsRow) {
  return {
    Teams: String(r.team_count),
    Rounds: String(r.rounds),
    "Draft format": r.format === "linear" ? "Linear" : "Snake",
    "Reverse the final round": onOff(r.reverse_final_round),
    "Captains play on their own team": onOff(r.captain_on_team),
    Players: r.count_mode === "at_least" ? "At least enough" : "Exactly enough",
    "Draft order": r.order_mode === "fixed" ? "Fixed" : "Random",
    "Use positions": onOff(r.positions_enabled),
  };
}

export function leagueSettingsView(l: League): Record<string, string> {
  return {
    "League name": l.name,
    Homepage: l.homepage_url ?? "None",
    "Default sort": l.name_sort === "last" ? "Last name" : "First name",
    ...draftRules(l),
    "Trade approval": tradeLabel(l),
  };
}

export function contactRulesView(l: League): Record<string, string> {
  const r = contactRules(l);
  return {
    "Players need a phone number": onOff(r.playerPhone),
    "Players need an email": onOff(r.playerEmail),
    "Captains need a phone number": onOff(r.captainPhone),
    "Captains need an email": onOff(r.captainEmail),
    "Captains see": { phone: "Phone #", email: "Email", both: "Both" }[captainsSee(l)],
  };
}

export function privacyView(l: League): Record<string, string> {
  return {
    "Show photos": onOff(l.show_photos ?? true),
    "Last names on the public board": onOff(l.public_last_names ?? true),
    "Captains see contact info for": (l.captains_see_all_contacts ?? false) ? "Everyone" : "Their own team",
  };
}

/** limits: position name → players per team (0 = any) */
export function seasonSettingsView(s: Season, limits: Record<string, number> = {}): Record<string, string> {
  return {
    "Season name": s.name,
    URL: s.slug,
    Starts: monthLabel(s.starts_on),
    Ends: monthLabel(s.ends_on),
    "Season link": s.link_url ?? "None",
    ...draftRules(s),
    "Pick timer": pickSecondsLabel(s.pick_seconds),
    "Trade approval": tradeLabel(s),
    ...Object.fromEntries(Object.entries(limits).map(([name, n]) => [`${name} per team`, n ? String(n) : "Any"])),
  };
}
