/**
 * Addresses that leagues and seasons can't use, because the site needs them.
 * League slugs sit at the top level (/bvla), season slugs under a league (/bvla/fall-2026).
 */

/** Top-level pages and names kept free for the future. */
export const RESERVED_LEAGUE_SLUGS = new Set([
  // Pages that exist
  "about",
  "account",
  "admin",
  "auth",
  "contact",
  "system",
  // Kept for later
  "api",
  "app",
  "billing",
  "blog",
  "dashboard",
  "docs",
  "draft",
  "drafts",
  "faq",
  "features",
  "help",
  "home",
  "join",
  "league",
  "leagues",
  "login",
  "logout",
  "mock",
  "news",
  "pricing",
  "privacy",
  "register",
  "reset",
  "season",
  "seasons",
  "settings",
  "signin",
  "signout",
  "signup",
  "status",
  "support",
  "terms",
  "www",
  // Files browsers and crawlers ask for
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "manifest.json",
  "_next",
]);

/** Pages under a league that a season slug would collide with. */
export const RESERVED_SEASON_SLUGS = new Set([
  "admin",
  "board",
  "draft",
  "history",
  "import",
  "join",
  "mock",
  "new",
  "players",
  "settings",
  "teams",
]);
