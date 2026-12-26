"use client";

import { Icon } from "@/components/icon";
import { useState, useTransition } from "react";

/** Share: a read-only link (the phone's share sheet; copied on a computer) */
export function ShareMock({ onShare }: { onShare: () => Promise<{ link?: string; error?: string }> }) {
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await onShare();
            if (!r.link) return setNote(r.error ?? "Couldn't make a link.");
            if (navigator.share) {
              try {
                await navigator.share({ title: "My mock draft", url: r.link });
                return;
              } catch (e) {
                if ((e as Error).name === "AbortError") return;
              }
            }
            try {
              await navigator.clipboard.writeText(r.link);
              setNote("Link copied ✓");
              setTimeout(() => setNote(null), 2500);
            } catch {
              window.prompt("Copy this link:", r.link);
            }
          })
        }
        title="A read-only link anyone can open"
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        Share <Icon name="share" />
      </button>
      {note && <span className="text-xs text-neutral-500">{note}</span>}
    </span>
  );
}
