import { describe, expect, it } from "vitest";
import { ttlCache } from "./ttl-cache";

describe("ttlCache", () => {
  it("reuses a value until it's older than the time limit", async () => {
    let t = 0;
    const cache = ttlCache<number>(1_000, 10, () => t);
    let loads = 0;
    const load = async () => ++loads;
    expect(await cache("a", load)).toBe(1);
    t = 999;
    expect(await cache("a", load)).toBe(1);
    t = 1_000;
    expect(await cache("a", load)).toBe(2);
  });

  it("shares one load between callers asking at the same moment", async () => {
    const cache = ttlCache<number>(1_000);
    let loads = 0;
    const load = async () => ++loads;
    const [x, y] = await Promise.all([cache("a", load), cache("a", load)]);
    expect([x, y, loads]).toEqual([1, 1, 1]);
  });

  it("keeps keys apart", async () => {
    const cache = ttlCache<string>(1_000);
    expect(await cache("a", async () => "A")).toBe("A");
    expect(await cache("b", async () => "B")).toBe("B");
  });

  it("forgets a result it shouldn't keep, and a failed load", async () => {
    const cache = ttlCache<{ error: boolean }>(1_000);
    let loads = 0;
    const flaky = async () => ({ error: ++loads === 1 });
    const keep = (v: { error: boolean }) => !v.error;
    expect(await cache("a", flaky, keep)).toEqual({ error: true });
    await Promise.resolve();
    expect(await cache("a", flaky, keep)).toEqual({ error: false });
    expect(loads).toBe(2);

    let tries = 0;
    const failing = async () => {
      if (++tries === 1) throw new Error("down");
      return { error: false };
    };
    await expect(cache("b", failing)).rejects.toThrow("down");
    await Promise.resolve();
    expect(await cache("b", failing)).toEqual({ error: false });
  });

  it("drops the oldest entry past the size limit", async () => {
    const cache = ttlCache<string>(1_000, 2);
    let loads = 0;
    const load = async () => `v${++loads}`;
    await cache("a", load);
    await cache("b", load);
    await cache("c", load);
    expect(await cache("a", load)).toBe("v4");
  });
});
