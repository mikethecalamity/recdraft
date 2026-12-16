import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Which deploy this is, baked into both the pages and /api/version, so open pages
  // can tell when a newer version has gone live (see components/update-watcher)
  env: {
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev",
  },
  // /sms stays the main address (it's the one registered with the carriers); this one also works
  // Ask browsers for a little more about the device (phone model, OS version) for the Activity page
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Accept-CH", value: "Sec-CH-UA-Model, Sec-CH-UA-Platform-Version, Sec-CH-UA-Full-Version-List" }],
      },
    ];
  },
  async redirects() {
    return [{ source: "/help/sms", destination: "/sms", permanent: true }];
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
