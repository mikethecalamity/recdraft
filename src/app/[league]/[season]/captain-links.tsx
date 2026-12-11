"use client";

import { useEffect, useState } from "react";
import type { BoardData } from "@/lib/board-data";
import { captainTextLinks, emailCaptainLinks } from "./actions";

type Row = { email?: "sent" | string; link?: string; textError?: string; texted?: boolean; copied?: boolean };

/** Opens the admin's messaging app with one captain's personal login link typed in. */
function textHref(phone: string, body: string): string {
  const number = phone.replace(/[^\d+]/g, "");
  const ios = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && "ontouchend" in document;
  return `sms:${number}${ios ? "&" : "?"}body=${encodeURIComponent(body)}`;
}

/**
 * "Send login links to captains?": shown right after the draft starts (and from
 * the admin bar). Email goes out automatically; texts open the admin's own
 * messaging app, one tap per captain, with that captain's personal link.
 */
export function CaptainLinks({
  leagueSlug,
  seasonSlug,
  seasonName,
  captains,
  teamNames,
  onClose,
}: {
  leagueSlug: string;
  seasonSlug: string;
  seasonName: string;
  captains: NonNullable<BoardData["captainContacts"]>;
  /** Team id → name */
  teamNames: Record<string, string>;
  onClose: () => void;
}) {
  const team = new Map(Object.entries(teamNames));
  const [byEmail, setByEmail] = useState(captains.some((c) => c.email));
  // Who gets sent their link (unchecked captains just get a Copy link button)
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(captains.filter((c) => c.email).map((c) => c.teamId)));
  const toggle = (teamId: string) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(teamId)) n.delete(teamId);
      else n.add(teamId);
      return n;
    });
  const sendTo = byEmail ? captains.filter((c) => chosen.has(c.teamId)) : [];
  // Texting comes later (automatic texting is on the to-do list)
  const byText = false;
  const [rows, setRows] = useState<Record<string, Row> | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  async function send() {
    setSending(true);
    setError(null);
    const next: Record<string, Row> = Object.fromEntries(captains.map((c) => [c.teamId, {}]));
    // Everyone's link (to copy), then email the checked captains
    const all = await captainTextLinks(leagueSlug, seasonSlug);
    if (all.error) setError(all.error);
    for (const x of all.links ?? []) next[x.teamId].link = x.link;
    if (sendTo.length) {
      const r = await emailCaptainLinks(
        leagueSlug,
        seasonSlug,
        sendTo.map((c) => c.teamId),
      );
      if (r.error) setError(r.error);
      for (const x of r.results ?? []) {
        next[x.teamId].email = x.error ?? "sent";
        next[x.teamId].link = x.link ?? next[x.teamId].link;
      }
    }
    if (byText) {
      const r = await captainTextLinks(leagueSlug, seasonSlug);
      if (r.error) setError(r.error);
      for (const x of r.links ?? []) {
        next[x.teamId].link = x.link;
        next[x.teamId].textError = x.error;
      }
    }
    setRows(next);
    setSending(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send login links to captains"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        <div>
          <h2 className="text-lg font-bold">Send login links to captains?</h2>
          <p className="text-sm text-neutral-500">
            Each captain gets their own link that logs them in. It&apos;s the same link before the draft, on draft day and afterwards, until
            the season is archived, so it&apos;s fine to send it again.
          </p>
        </div>

        {!rows ? (
          <>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Send by</legend>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={byEmail}
                  onChange={(e) => setByEmail(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-emerald-600"
                />
                <span>
                  <span className="text-sm font-medium">Email</span>
                  <span className="block text-xs text-neutral-500">Sent automatically to each checked captain.</span>
                </span>
              </label>
              <label className="flex cursor-not-allowed items-start gap-3 opacity-50">
                <input type="checkbox" checked={false} disabled className="mt-1 h-4 w-4" />
                <span>
                  <span className="text-sm font-medium">Text</span>{" "}
                  <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-[11px] font-semibold text-neutral-600 dark:bg-neutral-700 dark:text-neutral-200">
                    Coming soon
                  </span>
                </span>
              </label>
            </fieldset>
            <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
              {captains.map((c) => (
                <li key={c.teamId}>
                  <label className={`flex items-start gap-3 py-1.5 ${byEmail && c.email ? "cursor-pointer" : ""}`}>
                    <input
                      type="checkbox"
                      checked={byEmail && chosen.has(c.teamId)}
                      disabled={!byEmail || !c.email}
                      onChange={() => toggle(c.teamId)}
                      aria-label={`Send ${c.name} their link`}
                      className="mt-0.5 h-4 w-4 accent-emerald-600"
                    />
                    <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-3">
                      <span className="font-medium">
                        {c.name} <span className="font-normal text-neutral-500">· {team.get(c.teamId)}</span>
                      </span>
                      {/* Only what will actually be used: the email if Email is checked, the phone if Text is */}
                      <span className="text-neutral-500">
                        {[byText && (c.phone || "No phone"), byEmail && (c.email || "No email")].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={send}
                disabled={sending}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {sending
                  ? "Sending…"
                  : sendTo.length
                    ? `Send to ${sendTo.length} captain${sendTo.length === 1 ? "" : "s"}`
                    : "Show links to copy"}
              </button>
            </div>
          </>
        ) : (
          <>
            <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
              {captains.map((c) => {
                const row = rows[c.teamId] ?? {};
                return (
                  <li key={c.teamId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {c.name} <span className="font-normal text-neutral-500">· {team.get(c.teamId)}</span>
                      </span>
                      {row.email && (
                        <span
                          className={`block text-xs ${row.email === "sent" ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
                        >
                          {row.email === "sent" ? `✓ Emailed ${c.email}` : `Email: ${row.email}`}
                        </span>
                      )}
                      {byText && row.textError && (
                        <span className="block text-xs text-red-600 dark:text-red-400">Text: {row.textError}</span>
                      )}
                    </span>
                    {row.link && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(row.link!);
                            setRows((rs) => ({ ...rs!, [c.teamId]: { ...row, copied: true } }));
                          } catch {
                            window.prompt("Copy this link:", row.link);
                          }
                        }}
                        className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                      >
                        {row.copied ? "✓ Copied" : "Copy link"}
                      </button>
                    )}
                    {byText && row.link && c.phone && (
                      <a
                        href={textHref(c.phone, `Hi ${c.name.split(" ")[0]}! Here's your login for the ${seasonName} draft: ${row.link}`)}
                        onClick={() => setRows((rs) => ({ ...rs!, [c.teamId]: { ...row, texted: true } }))}
                        className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                          row.texted
                            ? "border border-neutral-300 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
                            : "bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                      >
                        {row.texted ? "✓ Text again" : `Text ${c.name.split(" ")[0]}`}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-neutral-500">
              Links work until the season is archived (then they just open the board). Changing a team&apos;s captain gives that team a new
              link. A link never logs in to an admin&apos;s account.
            </p>
            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** "Send captain links ✉" on the season's admin page: opens the same pop-up right there. */
export function SendCaptainLinks(props: Omit<Parameters<typeof CaptainLinks>[0], "onClose">) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
        Send captain links ✉
      </button>
      {open && <CaptainLinks {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
