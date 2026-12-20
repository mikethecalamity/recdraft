"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { promotePersonalMock } from "@/app/[league]/admin/seasons/personal-mock-actions";

/**
 * Add / Change mock draft: pick the official one from the complete mock drafts people made.
 * The current one shows as selected and can't be picked again.
 */
export function OfficialMockPicker({
  leagueSlug,
  seasonSlug,
  mocks,
  currentId,
  hasOfficial,
}: {
  leagueSlug: string;
  seasonSlug: string;
  mocks: { id: string; name: string; badge: string }[];
  currentId: string | null;
  hasOfficial: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const item =
    "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-neutral-100 disabled:cursor-default disabled:text-neutral-400 disabled:hover:bg-transparent dark:hover:bg-neutral-800";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={pending}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
      >
        {pending ? "Saving…" : hasOfficial ? "Change mock draft ▾" : "Add mock draft ▾"}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-20 mt-1 w-64 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
        >
          <p className="px-3 pb-1 pt-1.5 text-xs font-medium uppercase tracking-wide text-neutral-500">Official mock draft</p>
          {mocks.map((m) => {
            const current = m.id === currentId;
            return (
              <button
                key={m.id}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                disabled={current}
                className={item}
                onClick={() => {
                  setOpen(false);
                  setError(null);
                  start(async () => {
                    const r = await promotePersonalMock(leagueSlug, seasonSlug, m.id);
                    if (r.error) setError(r.error);
                  });
                }}
              >
                <span className="w-4 text-emerald-600">{current ? "✓" : ""}</span>
                <span className="flex-1 truncate">
                  {m.name}
                  {m.badge && <span className="ml-1">{m.badge}</span>}
                </span>
              </button>
            );
          })}
          {!mocks.length && <p className="px-3 py-2 text-sm text-neutral-500">No complete mock drafts yet.</p>}
          <Link
            href={`/${leagueSlug}/admin/seasons/${seasonSlug}/mock-drafts`}
            className="mt-1 block border-t border-neutral-200 px-3 py-2 text-sm text-emerald-700 hover:bg-neutral-100 dark:border-neutral-800 dark:text-emerald-400 dark:hover:bg-neutral-800"
          >
            All mock drafts →
          </Link>
        </div>
      )}
      {error && <p className="absolute left-0 top-full mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
