import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadBoard } from "@/lib/board-data";
import { tabFromPath } from "@/lib/board-tabs";
import { leagueTitle } from "@/lib/titles";
import { DraftBoard } from "../draft-board";

export async function generateMetadata({ params }: PageProps<"/[league]/[season]/[tab]">): Promise<Metadata> {
  return leagueTitle(params, "Draft board");
}

/** The board opened on a tab: /league/season/mock-draft, /teams, /players (or /board) */
export default function BoardTabPage({ params }: PageProps<"/[league]/[season]/[tab]">) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-500">Loading the board…</p>}>
      <BoardTab params={params} />
    </Suspense>
  );
}

async function BoardTab({ params }: Pick<PageProps<"/[league]/[season]/[tab]">, "params">) {
  const { league, season, tab } = await params;
  const initial = tabFromPath(tab);
  if (!initial) notFound();
  return <DraftBoard data={await loadBoard(league, season)} initialTab={initial} basePath={`/${league}/${season}`} />;
}
