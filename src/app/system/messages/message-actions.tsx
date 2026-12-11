"use client";

import { useState, useTransition } from "react";
import { setMessageStatus } from "../actions";

export function MessageActions({ id, resolved, replyHref }: { id: string; resolved: boolean; replyHref: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-red-600">{error}</span>}
      <a href={replyHref} className="rounded-lg px-3 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
        Reply by email
      </a>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setMessageStatus(id, !resolved);
            setError(r.error ?? null);
          })
        }
        className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
          resolved
            ? "border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            : "bg-emerald-600 text-white hover:bg-emerald-700"
        }`}
      >
        {pending ? "Saving…" : resolved ? "Reopen" : "Mark resolved"}
      </button>
    </span>
  );
}
