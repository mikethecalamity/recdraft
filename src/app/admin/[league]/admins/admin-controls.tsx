"use client";

import { useState, useTransition } from "react";
import type { AdminRole } from "@/lib/types";
import { cancelInvite, removeAdmin, resendInvite, setAdminRole } from "./actions";

function useAction() {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ error?: string; message?: string } | null>(null);
  const run = (fn: () => Promise<{ error?: string; message?: string }>) =>
    start(async () => {
      setNote(null);
      setNote(await fn());
    });
  return { pending, note, run };
}

const linkButton = "rounded-lg px-2 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800";

/** Owner-only controls on one admin row. */
export function AdminRowControls({
  slug,
  userId,
  name,
  role,
  isYou,
}: {
  slug: string;
  userId: string;
  name: string;
  role: AdminRole;
  isYou: boolean;
}) {
  const { pending, note, run } = useAction();
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-1">
        {role === "admin" ? (
          <button
            type="button"
            disabled={pending}
            className={`${linkButton} text-emerald-700 dark:text-emerald-400`}
            onClick={() => confirm(`Make ${name} an owner? Owners can add and remove admins.`) && run(() => setAdminRole(slug, userId, "owner"))}
          >
            Make owner
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            className={linkButton}
            onClick={() => run(() => setAdminRole(slug, userId, "admin"))}
          >
            Make admin
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          className={`${linkButton} text-red-600 dark:text-red-400`}
          onClick={() =>
            confirm(isYou ? "Remove yourself from this league? You'll lose access." : `Remove ${name} from this league's admins?`) &&
            run(() => removeAdmin(slug, userId))
          }
        >
          {isYou ? "Leave" : "Remove"}
        </button>
      </div>
      {note?.error && <p className="text-right text-xs text-red-600 dark:text-red-400">{note.error}</p>}
    </div>
  );
}

export function InviteRowControls({ slug, email }: { slug: string; email: string }) {
  const { pending, note, run } = useAction();
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-1">
        <button type="button" disabled={pending} className={linkButton} onClick={() => run(() => resendInvite(slug, email))}>
          Resend
        </button>
        <button
          type="button"
          disabled={pending}
          className={`${linkButton} text-red-600 dark:text-red-400`}
          onClick={() => run(() => cancelInvite(slug, email))}
        >
          Cancel
        </button>
      </div>
      {note?.error && <p className="text-right text-xs text-red-600 dark:text-red-400">{note.error}</p>}
      {note?.message && <p className="text-xs text-emerald-700 dark:text-emerald-400">{note.message}</p>}
    </div>
  );
}
