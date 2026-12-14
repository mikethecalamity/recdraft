import type { MetadataRoute } from "next";
import { GUIDES } from "@/lib/guides";

const SITE = (process.env.SITE_URL?.trim().replace(/\/+$/, "") || "https://recdraft.app").replace(/^http:\/\/(?!localhost)/, "https://");

/**
 * The pages search engines should know about: RecDraft's own public pages and guides.
 * (League and season boards aren't listed yet; search engines can still find public ones by links.)
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, changeFrequency: "weekly" | "monthly" | "yearly" = "monthly") => ({
    url: `${SITE}${path}`,
    changeFrequency,
    priority,
  });
  return [
    page("", 1, "weekly"),
    page("/about", 0.8),
    page("/faq", 0.8),
    page("/help", 0.7),
    ...GUIDES.map((g) => page(`/help/${g.slug}`, 0.6)),
    page("/request-access", 0.6),
    page("/contact", 0.5),
    page("/sms", 0.3, "yearly"),
    page("/privacy", 0.3, "yearly"),
    page("/terms", 0.3, "yearly"),
  ];
}
