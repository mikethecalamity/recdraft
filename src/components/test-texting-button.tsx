"use client";

import { useState, useTransition } from "react";
import { testTextingConnection } from "@/app/texting-actions";

/** Site admins: check Twilio again now (texting turns back on if it connects). */
export function TestTextingButton() {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const s = await testTextingConnection();
            setNote(s.ready ? "Connected: texting is on." : `Still off: ${s.reason}`);
          })
        }
        className="rounded-md border border-current px-2 py-0.5 text-xs font-medium hover:bg-white/40 disabled:opacity-50 dark:hover:bg-black/20"
      >
        {pending ? "Testing…" : "Test connection"}
      </button>
      {note && <span className="text-xs">{note}</span>}
    </span>
  );
}
