import { NextResponse } from "next/server";
import { slugify } from "@/lib/draft";
import { RESERVED_LEAGUE_SLUGS } from "@/lib/reserved";
import { siteOrigin } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

/** "Go to your league": /go?league=BVLA (or a pasted address) → /bvla. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = await siteOrigin();
  let typed = (url.searchParams.get("league") ?? "").trim();
  // Accept a pasted address like recdraft.app/bvla/fall-2026
  const path = typed.replace(/^https?:\/\//, "").split("/").filter(Boolean);
  if (path.length > 1 && path[0].includes(".")) typed = path[1];
  else if (path.length) typed = path[0];
  const slug = slugify(typed);
  const notFound = NextResponse.redirect(new URL("/?notfound=1", origin));
  if (!slug || RESERVED_LEAGUE_SLUGS.has(slug)) return notFound;
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("id").eq("slug", slug).maybeSingle();
  if (!league) return notFound;
  return NextResponse.redirect(new URL(`/${slug}`, origin));
}
