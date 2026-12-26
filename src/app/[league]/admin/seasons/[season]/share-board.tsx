"use client";

import { Icon } from "@/components/icon";
import { useState, useTransition } from "react";
import { emailBoardLink, getBoardLink, resetBoardLink } from "../board-actions";

/** "Share board": copy the link or email it, like sharing a Google Doc. Private seasons get a hard-to-guess link. */
export function ShareBoard({ leagueSlug, seasonSlug }: { leagueSlug: string; seasonSlug: string }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<{ url: string; isPrivate: boolean } | null>(null);
  const [emails, setEmails] = useState("");
  const [note, setNote] = useState<{ error?: string; message?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const show = () => {
    setOpen(true);
    if (link) return;
    start(async () => {
      const r = await getBoardLink(leagueSlug, seasonSlug);
      if (r.url) setLink({ url: r.url, isPrivate: !!r.isPrivate });
      else setNote({ error: r.error ?? "Couldn't get the link." });
    });
  };
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNote({ error: "Couldn't copy. Press and hold the link to copy it." });
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={show} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
        Share board <Icon name="share" />
      </button>
    );
  }

  return (
    <div className="basis-full space-y-3 rounded-xl border border-neutral-200 p-4 text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">Share board</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-neutral-400 hover:text-neutral-600">
          ✕
        </button>
      </div>
      <p className="text-sm text-neutral-500">
        {link?.isPrivate
          ? "This season is private, so this link is hard to guess. Anyone with it can watch the board."
          : "Anyone can watch this board. Captains still use their own links to pick."}
      </p>
      <div className="flex gap-2">
        <input
          readOnly
          value={link?.url ?? (pending ? "Making a link…" : "")}
          onFocus={(e) => e.target.select()}
          aria-label="Board link"
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
        />
        <button
          type="button"
          onClick={copy}
          disabled={!link}
          className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {copied ? "Copied ✓" : "Copy link"}
        </button>
      </div>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setNote(null);
            const r = await emailBoardLink(leagueSlug, seasonSlug, emails);
            if (r.sent) setEmails("");
            setNote(
              r.error
                ? { error: r.sent ? `Sent to ${r.sent}. ${r.error}` : r.error }
                : { message: `Sent to ${r.sent} ${r.sent === 1 ? "person" : "people"}.` },
            );
          });
        }}
      >
        <label className="block text-sm font-medium" htmlFor="share-emails">
          Email it to people
        </label>
        <textarea
          id="share-emails"
          value={emails}
          onChange={(e) => setEmails(e.target.value)}
          rows={2}
          placeholder="jamie@example.com, sam@example.com"
          autoCapitalize="none"
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {link?.isPrivate ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm("Make a new link? The current one stops working, so anyone who has it will need the new one.")) return;
                start(async () => {
                  const r = await resetBoardLink(leagueSlug, seasonSlug);
                  if (r.url) {
                    setLink({ url: r.url, isPrivate: true });
                    setNote({ message: "New link made. The old one no longer works." });
                  } else setNote({ error: r.error ?? "Couldn't make a new link." });
                });
              }}
              className="text-sm text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
            >
              Reset link
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={pending || !emails.trim()}
            className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {pending ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
      {note?.error && <p className="text-sm text-red-600 dark:text-red-400">{note.error}</p>}
      {note?.message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{note.message}</p>}
    </div>
  );
}
