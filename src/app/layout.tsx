import type { Metadata, Viewport } from "next";
import { UpdateWatcher } from "@/components/update-watcher";
import { SiteFooter } from "@/components/site-footer";
import { SITE, SITE_DESCRIPTION } from "@/lib/seo";
import "./globals.css";

export const metadata: Metadata = {
  // Every page: "RecDraft - <page>"; the home page has its own full title
  metadataBase: new URL(SITE),
  title: { default: "RecDraft: Live draft boards for rec leagues", template: "RecDraft - %s" },
  description: SITE_DESCRIPTION,
  applicationName: "RecDraft",
  openGraph: { siteName: "RecDraft", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

/**
 * Runs before the page paints, so there's no flash of the wrong theme:
 * the saved choice (light / dark), or the device's setting when it's "system".
 */
// Also saves the screen size (and whether it's a touch screen) for the Activity page's device details
const THEME_SCRIPT = `(function(){try{document.cookie="rd_screen="+screen.width+"x"+screen.height+"@"+(Math.round(devicePixelRatio*100)/100)+"%7C"+(navigator.maxTouchPoints>0?1:0)+";path=/;max-age=31536000;samesite=lax"}catch(e){}try{var t=localStorage.getItem("theme");var d=t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <SiteFooter />
        <UpdateWatcher />
      </body>
    </html>
  );
}
