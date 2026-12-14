import type { Metadata } from "next";
import { seasonLinkTitle } from "@/lib/titles";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DraftBoard } from "@/app/[league]/[season]/draft-board";
import { loadBoard } from "@/lib/board-data";
import { createAdminClient } from "@/lib/supabase/server";

// Private board links stay out of search engines
export async function generateMetadata({ params }: PageProps<"/b/[token]">): Promise<Metadata> {
  return seasonLinkTitle({ table: "season_share_links", column: "token" }, (await params).token, "Draft board");
}

/** A season's private board link: anyone with it can watch the board (read-only, like the public board). */
export default function SharedBoardPage({ params }: PageProps<"/b/[token]">) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-500">Loading the board…</p>}>
      <SharedBoard params={params} />
    </Suspense>
  );
}

async function SharedBoard({ params }: Pick<PageProps<"/b/[token]">, "params">) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const { data } = await createAdminClient()
    .from("season_share_links")
    .select("seasons(slug, leagues(slug))")
    .eq("token", token)
    .maybeSingle<{ seasons: { slug: string; leagues: { slug: string } } | null }>();
  if (!data?.seasons) notFound();
  return <DraftBoard data={await loadBoard(data.seasons.leagues.slug, data.seasons.slug, { shareKey: token })} basePath={`/b/${token}`} />;
}
