import type { Metadata } from "next";
import { seasonLinkTitle } from "@/lib/titles";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DraftBoard } from "@/app/[league]/[season]/draft-board";
import { loadBoard } from "@/lib/board-data";
import { tabFromPath } from "@/lib/board-tabs";
import { createAdminClient } from "@/lib/supabase/server";

export async function generateMetadata({ params }: PageProps<"/b/[token]/[tab]">): Promise<Metadata> {
  return seasonLinkTitle({ table: "season_share_links", column: "token" }, (await params).token, "Draft board");
}

/** A private board link opened on a tab: /b/<token>/teams */
export default function SharedBoardTabPage({ params }: PageProps<"/b/[token]/[tab]">) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-500">Loading the board…</p>}>
      <SharedBoardTab params={params} />
    </Suspense>
  );
}

async function SharedBoardTab({ params }: Pick<PageProps<"/b/[token]/[tab]">, "params">) {
  const { token, tab } = await params;
  const initial = tabFromPath(tab);
  if (!initial || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const { data } = await createAdminClient()
    .from("season_share_links")
    .select("seasons(slug, leagues(slug))")
    .eq("token", token)
    .maybeSingle<{ seasons: { slug: string; leagues: { slug: string } } | null }>();
  if (!data?.seasons) notFound();
  return (
    <DraftBoard
      data={await loadBoard(data.seasons.leagues.slug, data.seasons.slug, { shareKey: token })}
      initialTab={initial}
      basePath={`/b/${token}`}
    />
  );
}
