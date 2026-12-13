import { describe, expect, it } from "vitest";
import { pathForTab, tabFromPath } from "./board-tabs";

describe("board tab addresses", () => {
  it("maps both ways", () => {
    expect(tabFromPath("mock-draft")).toBe("mock");
    expect(tabFromPath("players")).toBe("available");
    expect(tabFromPath("nope")).toBeNull();
    expect(pathForTab("teams")).toBe("teams");
    expect(pathForTab("summary")).toBeNull();
  });
});
