import { defineConfig } from "vitest/config";

// Only the formal checks: npx vitest run --config verification/pick-saving/vitest.config.mts
// (kept out of the normal `npx vitest run`, which only picks up *.test.ts files)
export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ["*.check.ts"],
    testTimeout: 600_000,
  },
});
