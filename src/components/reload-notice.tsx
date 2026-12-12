"use client";

import { RELOAD_MESSAGE } from "@/lib/saved-draft";

/** Shown when a server call failed; the import is saved in this tab and comes back after the reload. */
export function ReloadNotice() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <span>{RELOAD_MESSAGE}</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-lg bg-amber-600 px-4 py-2 font-medium text-white hover:bg-amber-700"
      >
        Reload
      </button>
    </div>
  );
}
