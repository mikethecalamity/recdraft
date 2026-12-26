"use client";

import { Icon } from "@/components/icon";
import { useState, useTransition } from "react";
import { setLeaguePrivate } from "./actions";

/** Private (only this league's admins and site admins see it) or public. */
export function LeaguePrivacyButton({ slug, isPrivate }: { slug: string; isPrivate: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toggle = () => {
    const ok = confirm(
      isPrivate
        ? "Make this league public? Anyone with the address can see it and its public seasons, and it can be found from the home page."
        : "Make this league private? Only its admins and site admins will see it: players and captains won't be able to open its page or draft boards, and it can't be found from the home page.",
    );
    if (!ok) return;
    start(async () => {
      setError(null);
      const r = await setLeaguePrivate(slug, !isPrivate);
      if (r.error) setError(r.error);
    });
  };
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={toggle}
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
