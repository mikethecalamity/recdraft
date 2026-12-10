import { NextResponse, type NextRequest } from "next/server";
import { claimInvites } from "@/lib/invites";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

/**
 * Where Supabase email links land (sign-up confirmation now, captain magic links
 * later). Swaps the one-time code for a login session, then continues on.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"), origin);

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await claimInvites(data.user);
      return NextResponse.redirect(new URL(next, origin));
    }
  }
  return NextResponse.redirect(new URL("/admin/login?error=link", origin));
}
