"use client";

import { Icon } from "@/components/icon";
import { useRouter } from "next/navigation";
import { useUndoLater } from "@/components/undo-later";
import Link from "next/link";
import { useState, useTransition } from "react";
import { TrashButton } from "@/components/autosave";
import { cancelDraft, deleteSeason, lockSeason, setSeasonArchived, setSeasonPrivate, startDraft, unlockSeason } from "./season-actions";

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
      <Link href={`/${leagueSlug}/admin/seasons/${seasonSlug}/order`} className={primary}>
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
          confirm("Reset this draft? Every pick and the draft order are cleared and the season goes back to setup.") &&
          run(() => cancelDraft(leagueSlug, seasonSlug))
        }
      >
        {pending ? "Resetting…" : "Reset draft"}
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

export function ArchiveButton({
  leagueSlug,
  seasonSlug,
  archived,
  status,
}: {
  leagueSlug: string;
  seasonSlug: string;
  archived: boolean;
  status: "setup" | "drafting" | "complete" | "locked";
}) {
  const { pending, error, run } = useRun();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        title={archived ? "Unarchive" : "Archive"}
        aria-label={archived ? "Unarchive" : "Archive"}
        className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-50 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        onClick={() =>
          confirm(
            archived
              ? "Unarchive this season? It moves back to Active seasons."
              : `Archive this season? It moves to Past seasons and becomes read-only.${
                  status === "complete" ? " The draft gets locked and added to each player's draft history." : ""
                } Its draft board stays public, and you can unarchive it any time.`,
          ) && run(() => setSeasonArchived(leagueSlug, seasonSlug, !archived))
        }
      >
        <ArchiveIcon open={archived} />
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

/** Lock a finished draft (picks final, written to draft history), or unlock it to fix something. */
export function LockButton({ leagueSlug, seasonSlug, locked }: { leagueSlug: string; seasonSlug: string; locked: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={locked ? quiet : primary}
        onClick={() =>
          confirm(
            locked
              ? "Unlock this draft? Its picks come out of players' draft history until you lock it again."
              : "Lock this draft? Picks become final and are added to each player's draft history. Team names can't change after this.",
          ) && run(() => (locked ? unlockSeason(leagueSlug, seasonSlug) : lockSeason(leagueSlug, seasonSlug)))
        }
      >
        {pending ? (locked ? "Unlocking…" : "Locking…") : locked ? "Unlock" : "Lock draft"}
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

/** Archive box; with an up arrow for unarchive. */
function ArchiveIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
      {open ? <path d="M12 17v-6m-2.5 2.5L12 11l2.5 2.5" /> : <path d="M10 12h4" />}
    </svg>
  );
}

/** Delete a season (not archived ones). From the season's own page, goes back to the league. */
export function DeleteSeasonButton({
  leagueSlug,
  seasonSlug,
  seasonId,
  seasonName,
  status,
  backToLeague,
}: {
  leagueSlug: string;
  seasonSlug: string;
  seasonId: string;
  seasonName: string;
  status: "setup" | "drafting" | "complete" | "locked";
  backToLeague?: boolean;
}) {
  const { later } = useUndoLater();
  const router = useRouter();
  const extra =
    status === "setup" ? "" : status === "locked" ? " Its picks are removed from every player's draft history." : " Every pick is deleted.";
  return (
    <TrashButton
      label="Delete season"
      onClick={() => {
        if (!confirm(`Delete ${seasonName}? Its roster, captains and teams are deleted.${extra}`)) return;
        // Hidden right away with an Undo bar; really deleted once the bar goes away
        later(seasonId, `Deleted ${seasonName}`, () => deleteSeason(leagueSlug, seasonSlug));
        if (backToLeague) router.push(`/${leagueSlug}/admin`);
      }}
    />
  );
}

/** Private (only league admins see it) or public. Only before the draft starts. */
export function PrivacyButton({ leagueSlug, seasonSlug, isPrivate }: { leagueSlug: string; seasonSlug: string; isPrivate: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          confirm(
            isPrivate
              ? "Make this season public? Anyone can see its draft board, and you can send captains their links."
              : "Make this season private? Only league admins will see it, and captain links can't be sent.",
          ) && run(() => setSeasonPrivate(leagueSlug, seasonSlug, !isPrivate))
        }
        className="rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        {isPrivate ? (
          <>
            <Icon name="public" /> Make public
          </>
        ) : (
          <>
            <Icon name="lock" /> Make private
          </>
        )}
      </button>
    </span>
  );
}

/** Past seasons: an eye to show or hide the season on the league's public pages. */
export function VisibilityToggle({ leagueSlug, seasonSlug, isPrivate }: { leagueSlug: string; seasonSlug: string; isPrivate: boolean }) {
  const { pending, error, run } = useRun();
  const label = isPrivate ? "Hidden from the public: tap to show it" : "Shown on public pages: tap to hide it";
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      <button
        type="button"
        disabled={pending}
        aria-label={label}
        aria-pressed={!isPrivate}
        title={label}
        onClick={() => run(() => setSeasonPrivate(leagueSlug, seasonSlug, !isPrivate))}
        className={`rounded-lg p-2 transition hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800 ${
          isPrivate ? "text-neutral-400" : "text-emerald-600 dark:text-emerald-400"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {isPrivate && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </span>
  );
}
