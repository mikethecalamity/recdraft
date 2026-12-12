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
  "c", // captain links: /c/<token>
  "m", // guest mock draft links: /m/<token>
  "contact",
  "go",
  "privacy",
  "request-access",
  "sms", // how text messages work (for carriers and players)
  "terms",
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
  "analytics",
  "board",
  "draft",
  "history",
  "import",
  "join",
  "live",
  "mock",
  "new",
  "now",
  "players",
  "settings",
  "teams",
]);
