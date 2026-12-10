import type { Metadata } from "next";
import { Suspense } from "react";
import { loadBoard } from "@/lib/board-data";
import { DraftBoard } from "./draft-board";

export async function generateMetadata({ params }: PageProps<"/[league]/[season]">): Promise<Metadata> {
  const { league, season } = await params;
  return { title: `${season} draft · ${league} · RecDraft` };
}

export default function BoardPage({ params }: PageProps<"/[league]/[season]">) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-500">Loading the board…</p>}>
      <Board params={params} />
    </Suspense>
  );
}

async function Board({ params }: { params: PageProps<"/[league]/[season]">["params"] }) {
  const { league, season } = await params;
  return <DraftBoard data={await loadBoard(league, season)} />;
}
