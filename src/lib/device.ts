/** What a browser tells us about itself, beyond the user agent (all optional) */
export interface ClientInfo {
  /** Sec-CH-UA-Platform, e.g. "Android", "Windows" */
  platform?: string;
  /** Sec-CH-UA-Platform-Version, e.g. "16.0.0" (Windows 11 reports 13+) */
  platformVersion?: string;
  /** Sec-CH-UA-Model, e.g. "Pixel 9" (phones and tablets) */
  model?: string;
  /** Sec-CH-UA-Mobile */
  mobile?: boolean;
  /** Browser and version from Sec-CH-UA-Full-Version-List, e.g. "Chrome 158.0.7400.12" */
  browser?: string;
  /** Screen size in CSS pixels and pixel ratio, e.g. "1920x1080@1" */
  screen?: string;
  /** Has a touch screen */
  touch?: boolean;
}

const TV =
  /SMART-TV|SmartTV|Tizen|Web0S|webOS|NetCast|BRAVIA|AFT[A-Z]|CrKey|Roku|HbbTV|GoogleTV|Android TV|; TV\b|AppleTV|PlayStation|Xbox/i;

/** "Chrome 158 on Android 16 · Pixel 9 · 412×915": as much as is known, short */
export function describeDevice(ua: string | null, client: ClientInfo | null = null): string | null {
  if (!ua && !client) return null;
  const u = ua ?? "";
  const c = client ?? {};
  const tv = TV.test(u);

  const browser =
    c.browser?.replace(/^(\S+ \d+).*$/, "$1") ??
    match(u, /Edg(?:e|A|iOS)?\/(\d+)/, "Edge") ??
    match(u, /SamsungBrowser\/(\d+)/, "Samsung Internet") ??
    match(u, /Silk\/(\d+)/, "Silk") ??
    match(u, /OPR\/(\d+)/, "Opera") ??
    match(u, /(?:CriOS|Chrome)\/(\d+)/, "Chrome") ??
    match(u, /(?:FxiOS|Firefox)\/(\d+)/, "Firefox") ??
    (/Safari\//.test(u) ? (match(u, /Version\/(\d+(?:\.\d+)?)/, "Safari") ?? "Safari") : null);

  const os = osName(u, c);
  const kind = tv
    ? "TV"
    : /iPad/.test(u)
      ? "tablet"
      : c.mobile || /Mobile|iPhone/.test(u)
        ? "phone"
        : c.touch && /Android/.test(u)
          ? "tablet"
          : null;
  const model = c.model || tvModel(u);
  const screen = c.screen?.replace(/^(\d+)x(\d+).*$/, "$1×$2");

  const head = [browser, os].filter(Boolean).join(" on ");
  return [head || null, model || null, kind, screen || null].filter(Boolean).join(" · ") || null;
}

function match(ua: string, re: RegExp, name: string) {
  const m = ua.match(re);
  return m ? `${name} ${m[1]}` : null;
}

function osName(ua: string, c: ClientInfo): string | null {
  const v = c.platformVersion;
  const major = v ? Number(v.split(".")[0]) : null;
  if (c.platform === "Windows" && major != null) return major >= 13 ? "Windows 11" : major > 0 ? "Windows 10" : "Windows";
  if (c.platform === "Android" && v) return `Android ${v.replace(/\.0(\.0)?$/, "")}`;
  if (c.platform === "macOS" && v) return `macOS ${v.split(".").slice(0, 2).join(".")}`;
  if (c.platform === "Chrome OS") return "ChromeOS";
  const ios = ua.match(/(?:iPhone|iPad|iPod).*? OS (\d+)(?:_(\d+))?/);
  if (ios) return `iOS ${ios[1]}${ios[2] ? `.${ios[2]}` : ""}`;
  if (/Tizen/.test(ua)) return "Tizen";
  if (/Web0S|webOS/i.test(ua)) return "webOS";
  const android = ua.match(/Android (\d+(?:\.\d+)?)/);
  if (android) return `Android ${android[1]}`;
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Mac OS X/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  if (/Linux/.test(ua)) return "Linux";
  return c.platform || null;
}

/** Fire TV sticks and Android TVs name themselves in the user agent */
function tvModel(ua: string): string | null {
  const m = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/);
  return m && !/^K$/.test(m[1]) && TV.test(ua) ? m[1].trim() : null;
}

/** Reads the browser hints off a request's headers */
export function clientFromHeaders(h: { get(name: string): string | null }, screenCookie?: string | null): ClientInfo | null {
  const unq = (v: string | null) => (v ? v.replace(/^"|"$/g, "") : undefined);
  const full = h.get("sec-ch-ua-full-version-list") ?? h.get("sec-ch-ua");
  // Skip the made-up "Not A Brand" entries and the bare engine when a real browser is listed
  const brands = [...(full ?? "").matchAll(/"([^"]+)";v="([^"]+)"/g)]
    .map((m) => ({ name: m[1], v: m[2] }))
    .filter((b) => !/Not.?A.?Brand/i.test(b.name));
  const brand = brands.find((b) => b.name !== "Chromium") ?? brands[0];
  const [screen, touch] = (screenCookie ?? "").split("|");
  const info: ClientInfo = {
    platform: unq(h.get("sec-ch-ua-platform")),
    platformVersion: unq(h.get("sec-ch-ua-platform-version")),
    model: unq(h.get("sec-ch-ua-model")) || undefined,
    mobile: h.get("sec-ch-ua-mobile") === "?1" ? true : h.get("sec-ch-ua-mobile") === "?0" ? false : undefined,
    browser: brand ? `${brand.name.replace(/^Google /, "").replace(/^Microsoft /, "")} ${brand.v}` : undefined,
    screen: /^\d+x\d+@[\d.]+$/.test(screen ?? "") ? screen : undefined,
    touch: touch === "1" ? true : touch === "0" ? false : undefined,
  };
  const kept = Object.fromEntries(Object.entries(info).filter(([, v]) => v !== undefined && v !== ""));
  return Object.keys(kept).length ? (kept as ClientInfo) : null;
}
