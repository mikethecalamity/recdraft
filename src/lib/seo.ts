/** The site's public address (search engines, link previews, canonical links) */
export const SITE = (process.env.SITE_URL?.trim().replace(/\/+$/, "") || "https://recdraft.app").replace(
  /^http:\/\/(?!localhost)/,
  "https://",
);

export const SITE_DESCRIPTION =
  "Run your league's captain draft live: snake or linear drafts, captain links, package deals, trades and mock drafts. Free draft boards for recreational sports leagues.";

/** A page's own description and canonical address (the one address search engines should use for it) */
export const pageMeta = (path: string, description: string) => ({
  description,
  alternates: { canonical: path },
  openGraph: { description, url: path },
});
