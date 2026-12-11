"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { shareMockDraft, stopSharingMockDraft } from "../../actions";

const card = "space-y-3 rounded-xl border border-neutral-200 p-4 sm:p-5 dark:border-neutral-800";

/** "Who's making the mock draft?": yourself, or send someone a link. */
export function WhoMakesIt({
  leagueSlug,
  seasonSlug,
  people,
  selfHref,
}: {
  leagueSlug: string;
  seasonSlug: string;
  /** League players with an email, to pick from */
  people: { id: string; name: string }[];
  selfHref: string;
}) {
  const [sending, setSending] = useState(false);
  return (
    <div className="space-y-4">
      <h2 className="font-semibold">Who&apos;s making the mock draft?</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <Link
          href={selfHref}
          className="rounded-xl border border-neutral-300 p-4 hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40"
        >
          <span className="block font-semibold">✏️ I&apos;ll make it myself</span>
          <span className="text-sm text-neutral-500">Put the players on the board here</span>
        </Link>
        <button
          type="button"
          onClick={() => setSending(true)}
          className={`rounded-xl border p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 ${
            sending ? "border-emerald-500" : "border-neutral-300 dark:border-neutral-700"
          }`}
        >
          <span className="block font-semibold">✉️ Send it to someone</span>
          <span className="text-sm text-neutral-500">They get a link to make it (no account needed)</span>
        </button>
      </div>
      {sending && <ShareForm leagueSlug={leagueSlug} seasonSlug={seasonSlug} people={people} />}
    </div>
  );
}

function ShareForm({ leagueSlug, seasonSlug, people }: { leagueSlug: string; seasonSlug: string; people: { id: string; name: string }[] }) {
  const [email, setEmail] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className={card}>
      <p className="text-sm text-neutral-500">
        They get a permanent link to make the league&apos;s mock draft, which everyone sees on the board. It stops being editable when the
        draft starts.
      </p>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">A player in the league</span>
        <select
          value={playerId}
          onChange={(e) => {
            setPlayerId(e.target.value);
            if (e.target.value) setEmail("");
          }}
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
        >
          <option value="">Choose a player…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Or an email</span>
        <input
          type="email"
          value={email}
          autoCapitalize="none"
          onChange={(e) => {
            setEmail(e.target.value);
            if (e.target.value) setPlayerId("");
          }}
          placeholder="someone@example.com"
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
        />
      </label>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={pending || (!email.trim() && !playerId)}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await shareMockDraft(leagueSlug, seasonSlug, playerId ? { playerId } : { email });
              if (r.error) setError(r.error);
            })
          }
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send link"}
        </button>
      </div>
    </div>
  );
}

/** Shared with someone: their link, Copy, Stop sharing. */
export function MockShare({
  leagueSlug,
  seasonSlug,
  link,
  who,
  open,
}: {
  leagueSlug: string;
  seasonSlug: string;
  link: string;
  who: string;
  /** Still editable through the link (before the draft) */
  open: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300 bg-violet-50 px-4 py-3 text-sm dark:border-violet-800 dark:bg-violet-950/40">
      <span>
        Shared with <span className="font-medium">{who}</span>
        {open ? ": they can edit it until the draft starts. You can edit it too." : ". Their link is read-only now that the draft started."}
      </span>
      <span className="flex items-center gap-2">
        {error && <span className="text-xs text-red-600">{error}</span>}
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            } catch {
              window.prompt("Copy this link:", link);
            }
          }}
          className="rounded-lg border border-neutral-300 px-3 py-1 font-medium hover:bg-white dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          {copied ? "✓ Copied" : "Copy link"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            confirm(`Stop sharing? ${who}'s link will stop working.`) &&
            start(async () => {
              const r = await stopSharingMockDraft(leagueSlug, seasonSlug);
              if (r.error) setError(r.error);
            })
          }
          className="rounded-lg px-3 py-1 text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950"
        >
          Stop sharing
        </button>
      </span>
    </div>
  );
}
