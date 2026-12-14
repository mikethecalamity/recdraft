import type { MetadataRoute } from "next";

/**
 * Search engines can index public pages, but stay out of admin and account pages.
 * (Private links like mock drafts and share boards say "noindex" themselves.)
 */
export default function robots(): MetadataRoute.Robots {
  const site = (process.env.SITE_URL?.trim().replace(/\/+$/, "") || "https://recdraft.app").replace(/^http:\/\/(?!localhost)/, "https://");
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/system", "/account", "/auth", "/*/admin"] }],
    sitemap: `${site}/sitemap.xml`,
  };
}
