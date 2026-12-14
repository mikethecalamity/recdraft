import Link from "next/link";
import { Suspense } from "react";
import { TextingBanner } from "@/components/texting-banner";
import { UndoLaterProvider } from "@/components/undo-later";
import { requireLeagueAdmin, requireNamedUser } from "@/lib/auth";
import { viewerIsSiteAdmin } from "@/lib/site-admin";

/** League admin pages; site admins see a banner while they're in someone else's league. */
export default function LeagueAdminLayout({ children, params }: LayoutProps<"/[league]/admin">) {
  return (
    <>
      <Suspense fallback={null}>
        <NameGate />
      </Suspense>
      <Suspense fallback={null}>
        <SiteAdminBanner params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <AdminTextingBanner params={params} />
      </Suspense>
      <UndoLaterProvider>{children}</UndoLaterProvider>
    </>
  );
}

/** No first and last name on their login yet: off to Account to add it. */
async function NameGate() {
  await requireNamedUser();
  return null;
}

async function SiteAdminBanner({ params }: { params: LayoutProps<"/[league]/admin">["params"] }) {
  const { league: slug } = await params;
  const { siteAdmin, league } = await requireLeagueAdmin(slug);
  if (!siteAdmin) return null;
  return (
    <div className="bg-violet-600 px-4 py-2 text-center text-sm text-white">
      Viewing <span className="font-semibold">{league.name}</span> as site admin. Changes you make here are logged.{" "}
      <Link href="/system" className="font-medium underline">
        Back to Site admin
      </Link>
    </div>
  );
}

/** Texting is off (Twilio): shown to the league's admins; site admins can test the connection. */
async function AdminTextingBanner({ params }: { params: LayoutProps<"/[league]/admin">["params"] }) {
  const { league: slug } = await params;
  await requireLeagueAdmin(slug);
  return <TextingBanner siteAdmin={await viewerIsSiteAdmin()} />;
}
