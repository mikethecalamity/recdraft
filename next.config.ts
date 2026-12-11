import type { NextConfig } from "next";

// Hidden from search engines until launch: set ALLOW_INDEXING=true to let Google in
const allowIndexing = process.env.ALLOW_INDEXING === "true";

const nextConfig: NextConfig = {
  cacheComponents: true,
  async headers() {
    // Covers everything (pages, images, files), not just HTML pages
    return allowIndexing ? [] : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  // Lets phones and tablets on your home network use the dev server
  // (`npm run dev:lan`, then open http://<your computer's IP>:3000).
  // Private network ranges only; this has no effect in production.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
