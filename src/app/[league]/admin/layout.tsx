import Link from "next/link";
import { Suspense } from "react";
import { requireLeagueAdmin } from "@/lib/auth";

/** League admin pages; site admins see a banner while they're in someone else's league. */
export default function LeagueAdminLayout({ children, params }: LayoutProps<"/[league]/admin">) {
  return (
    <>
      <Suspense fallback={null}>
        <SiteAdminBanner params={params} />
      </Suspense>
      {children}
    </>
  );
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
