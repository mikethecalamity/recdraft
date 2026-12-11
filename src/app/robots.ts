import type { MetadataRoute } from "next";

/**
 * Lets crawlers read pages (so they see the "noindex" tag and drop them) but
 * keeps them out of admin and account pages for good.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/system", "/account", "/auth", "/*/admin"] }] };
}
