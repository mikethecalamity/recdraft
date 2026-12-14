import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { leagueSender, sendEmail } from "@/lib/email";
import { linkOrigin } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/server";
import type { League, Season } from "@/lib/types";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false, follow: false } };

/** A guest's email confirmation: marks it confirmed, emails them their mock's link, and opens it. */
export default function VerifyMockPage({ params }: PageProps<"/verify-mock/[code]">) {
  return (
    <Suspense fallback={<Page title="Confirming…">One moment…</Page>}>
      <Verify params={params} />
    </Suspense>
  );
}

async function Verify({ params }: { params: PageProps<"/verify-mock/[code]">["params"] }) {
  const { code } = await params;
  const db = createAdminClient();
  const { data: mock } = /^[A-Za-z0-9]{16,64}$/.test(code)
    ? await db
        .from("personal_mocks")
        .select("id, season_id, token, name, email")
        .eq("verify_code", code)
        .maybeSingle<{ id: string; season_id: string; token: string; name: string; email: string | null }>()
    : { data: null };
  if (!mock) {
    return (
      <Page title="Link expired">
        <p className="text-neutral-500">
          This confirmation link has already been used or is out of date. Check your email for your mock draft link.
        </p>
      </Page>
    );
  }
  await db.from("personal_mocks").update({ verified_at: new Date().toISOString(), verify_code: null }).eq("id", mock.id);
  // Their link back to it, by email
  const { data: season } = await db.from("seasons").select("*").eq("id", mock.season_id).maybeSingle<Season>();
  const { data: league } = season ? await db.from("leagues").select("*").eq("id", season.league_id).maybeSingle<League>() : { data: null };
  if (mock.email && season && league) {
    const link = `${await linkOrigin()}/p/${mock.token}`;
    const first = mock.name.split(" ")[0];
    await sendEmail({
      from: leagueSender(league),
      to: mock.email,
      subject: `Your mock draft: ${league.name} ${season.name}`,
      text: `Hi ${first}!\n\nHere is your mock draft link, for your own mock draft for the ${league.name} ${season.name} draft. It saves as you go, and only you and the league admins see it. Keep this email to come back to it.\n\n${link}`,
      html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717"><p style="font-size:22px;font-weight:800;margin:0 0 24px">${league.name.replace(/[<>&"]/g, "")}</p><h1 style="font-size:20px;margin:0 0 12px">Here is your mock draft link</h1><p style="font-size:15px;line-height:1.5;margin:0 0 24px">It saves as you go, and only you and the league admins see it. Keep this email to come back to it.</p><p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Open my mock draft</a></p><p style="font-size:13px;line-height:1.5;color:#737373;margin:0">This link is just for you, so keep it to yourself.</p></div>`,
    });
  }
  redirect(`/p/${mock.token}`);
}
