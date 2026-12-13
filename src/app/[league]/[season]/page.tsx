import { leagueTitle } from "@/lib/titles";
import type { Metadata } from "next";
import { Suspense } from "react";
import { loadBoard } from "@/lib/board-data";
import { DraftBoard } from "./draft-board";

export async function generateMetadata({ params }: PageProps<"/[league]/[season]">): Promise<Metadata> {
  return leagueTitle(params, "Draft board");
}

export default function BoardPage({ params, searchParams }: PageProps<"/[league]/[season]">) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-500">Loading the board…</p>}>
      <Board params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Board({ params, searchParams }: Pick<PageProps<"/[league]/[season]">, "params" | "searchParams">) {
  const { league, season } = await params;
  const { links, tab } = await searchParams;
  // ?links=1 right after Start Draft: offer to send captains their login links
  return (
    <DraftBoard
      data={await loadBoard(league, season)}
      askToSendLinks={links === "1"}
      initialTab={tab === "mock" ? "mock" : undefined}
      basePath={`/${league}/${season}`}
    />
  );
}
