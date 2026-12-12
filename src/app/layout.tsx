import type { Metadata, Viewport } from "next";
import { UpdateWatcher } from "@/components/update-watcher";
import { SiteFooter } from "@/components/site-footer";
import "./globals.css";

export const metadata: Metadata = {
  // Every page: "RecDraft - <page>"; the home page is just "RecDraft"
  title: { default: "RecDraft", template: "RecDraft - %s" },
  description: "Live draft boards for recreational leagues.",
  // Hidden from search engines until launch (ALLOW_INDEXING=true lets them in)
  robots: process.env.ALLOW_INDEXING === "true" ? undefined : { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

/**
 * Runs before the page paints, so there's no flash of the wrong theme:
 * the saved choice (light / dark), or the device's setting when it's "system".
 */
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");var d=t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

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
