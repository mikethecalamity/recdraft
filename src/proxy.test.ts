import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, o: { cookies: { setAll: (c: object[]) => void } }) => ({
    auth: { getClaims: () => getClaims(o.cookies.setAll) },
  }),
}));

import { proxy } from "./proxy";

const ask = (path: string, cookie?: string) => proxy(new NextRequest(`https://example.com${path}`, { headers: cookie ? { cookie } : {} }));

describe("proxy", () => {
  beforeEach(() => void getClaims.mockReset());

  it("passes on a refreshed session, split cookies too", async () => {
    getClaims.mockImplementation((setAll) => setAll([{ name: "sb-abc-auth-token.0", value: "new", options: {} }]));
    const res = await ask("/league/season", "sb-abc-auth-token.0=old; sb-abc-auth-token.1=old");
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.cookies.get("sb-abc-auth-token.0")?.value).toBe("new");
  });

  it("answers bots looking for .php pages without building one", async () => {
    expect((await ask("/wp-admin/install.php")).status).toBe(404);
    expect(getClaims).not.toHaveBeenCalled();
  });
});
