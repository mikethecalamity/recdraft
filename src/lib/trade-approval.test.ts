import { describe, expect, it } from "vitest";
import { parseTradeApproval, tradeApprovalOf } from "./trade-approval";

describe("trade approval", () => {
  it("defaults to Captain + Admin", () => {
    expect(tradeApprovalOf({})).toBe("captain_admin");
    expect(tradeApprovalOf({ trade_approval: null })).toBe("captain_admin");
    expect(parseTradeApproval(null)).toBe("captain_admin");
    expect(parseTradeApproval("nonsense")).toBe("captain_admin");
  });
  it("reads Captain", () => {
    expect(tradeApprovalOf({ trade_approval: "captain" })).toBe("captain");
    expect(parseTradeApproval("captain")).toBe("captain");
  });
});
