"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { cancelDraft, setSeasonArchived, startDraft } from "./actions";

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
    });
  return { pending, error, run };
}

const primary = "rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50";
const quiet = "rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800";

/**
 * Start Draft. Shuffle mode starts right away after confirming; fixed mode goes
 * to the page where the admin sets the order. Disabled with the first problem
 * when the season isn't ready.
 */
export function StartDraftButton({
  leagueSlug,
  seasonSlug,
  seasonName,
  orderMode,
  problem,
  label = "Start Draft",
}: {
  leagueSlug: string;
  seasonSlug: string;
  seasonName: string;
  orderMode: "shuffle" | "fixed";
  /** First thing blocking the draft, if any */
  problem?: string;
  label?: string;
}) {
  const { pending, error, run } = useRun();
  if (orderMode === "fixed" && !problem) {
    return (
      <Link href={`/admin/${leagueSlug}/seasons/${seasonSlug}/order`} className={primary}>
        {label}
      </Link>
    );
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending || !!problem}
        title={problem ? `Not ready: ${problem}` : undefined}
        className={primary}
        onClick={() =>
          confirm(
            label === "Start Draft"
              ? `Start the ${seasonName} draft? The draft order will be shuffled and captains filled in.`
              : "Reshuffle the draft order?",
          ) && run(() => startDraft(leagueSlug, seasonSlug))
        }
      >
        {pending ? "Starting…" : label}
      </button>
      {error && <span className="max-w-xs text-right text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

export function CancelDraftButton({ leagueSlug, seasonSlug }: { leagueSlug: string; seasonSlug: string }) {
  const { pending, error, run } = useRun();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={`${quiet} text-red-600 dark:text-red-400`}
        onClick={() =>
          confirm("Cancel this draft? Every pick and the draft order are cleared and the season goes back to setup.") &&
          run(() => cancelDraft(leagueSlug, seasonSlug))
        }
      >
        {pending ? "Cancelling…" : "Cancel draft"}
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

export function ArchiveButton({ leagueSlug, seasonSlug, archived }: { leagueSlug: string; seasonSlug: string; archived: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={quiet}
        onClick={() =>
          confirm(
            archived
              ? "Unarchive this season? It moves back to Active seasons."
              : "Archive this season? It moves to Past seasons. Its draft board stays public, and you can unarchive it any time.",
          ) && run(() => setSeasonArchived(leagueSlug, seasonSlug, !archived))
        }
      >
        {archived ? "Unarchive" : "Archive"}
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}
