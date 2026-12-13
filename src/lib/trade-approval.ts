/** Who has to OK a trade: the other captain only, or the other captain and then a league admin. */
export type TradeApproval = "captain" | "captain_admin";

export const TRADE_APPROVAL_OPTIONS: { value: TradeApproval; label: string; hint: string }[] = [
  { value: "captain", label: "Captain", hint: "A trade goes through as soon as the other captain accepts it." },
  { value: "captain_admin", label: "Captain + Admin", hint: "After the other captain accepts, a league admin approves the trade." },
];

/** A league or season setting, read safely (the column is missing before its migration runs). */
export function tradeApprovalOf(row: { trade_approval?: string | null }): TradeApproval {
  return row.trade_approval === "captain" ? "captain" : "captain_admin";
}

/** Reads the form value, defaulting to Captain + Admin. */
export function parseTradeApproval(value: unknown): TradeApproval {
  return value === "captain" ? "captain" : "captain_admin";
}
