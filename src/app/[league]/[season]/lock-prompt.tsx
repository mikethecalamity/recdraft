"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { lockSeason } from "@/app/[league]/admin/seasons/season-actions";

/** Shown to admins when the last pick goes in: "Would you like to lock the draft results?" */
export function LockPrompt({
  leagueSlug,
  seasonSlug,
  openTrades = 0,
  onClose,
}: {
  leagueSlug: string;
  seasonSlug: string;
  /** Trades still waiting on a captain or an admin: locking cancels them */
  openTrades?: number;
  onClose: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lock the draft results"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        <h2 className="text-lg font-bold">The board is full! Would you like to lock the draft results?</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-600 dark:text-neutral-300">
          <li>The results go into each player&apos;s draft history</li>
          <li>Trades close, and captains get their Text team button</li>
          <li>You can still edit the board and team names until the season is archived</li>
        </ul>
        {openTrades > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            {openTrades} trade{openTrades === 1 ? " is" : "s are"} still open and will be cancelled. Approve or reject{" "}
            {openTrades === 1 ? "it" : "them"} first if you want.
          </p>
        )}
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            Not now
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await lockSeason(leagueSlug, seasonSlug);
                if (r.error) return setError(r.error);
                onClose();
                router.refresh();
              })
            }
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "Locking…" : "Lock results"}
          </button>
        </div>
      </div>
    </div>
  );
}
