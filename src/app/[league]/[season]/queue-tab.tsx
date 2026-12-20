"use client";

import type { BoardData } from "@/lib/board-data";
import { MyListView, type MyList } from "./captain";
import { comparePlayers, expectedSpots, useLikely, type PlayerSort } from "./player-order";
import { statsOf } from "./board-logic";
import type { ColorOf } from "./board-shared";

/**
 * A captain's queue, in their order. During the draft each player gets a note: likely still there at
 * their next pick, or likely gone before it (if every team drafts by rank; worked out on the phone).
 */
export function QueueTab({
  data,
  list,
  colorOf,
  onOpen,
}: {
  data: BoardData;
  list: MyList;
  colorOf: ColorOf;
  onOpen: (id: string) => void;
}) {
  const undrafted = new Set(data.available);
  // Ranked by xRank, else average pick (no ranking at all: no notes)
  const expected = expectedSpots(data, (p) => statsOf(p)?.average.overall);
  const by: PlayerSort = Object.keys(data.xrank).length ? "xrank" : "avg";
  const ranking = data.pickHistory
    ? Object.values(data.players)
        .filter((p) => undrafted.has(p.id))
        .sort(comparePlayers(data, by, expected))
        .map((p) => p.id)
    : [];
  const { takenAt, next } = useLikely(data, ranking);
  return (
    <MyListView
      list={list}
      data={data}
      colorOf={colorOf}
      onOpen={onOpen}
      takenBy={(id) => (undrafted.has(id) ? undefined : "a team")}
      note={(id) => {
        if (!next) return undefined;
        const at = takenAt.get(id);
        return at !== undefined && at < next
          ? { text: `Likely gone before your pick (#${next})`, warn: true }
          : { text: `Likely there at #${next}` };
      }}
    />
  );
}
