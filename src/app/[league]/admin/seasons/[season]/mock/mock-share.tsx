"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { shareMockDraft, stopSharingMockDraft } from "../../league-mock-actions";

const card = "space-y-3 rounded-xl border border-neutral-200 p-4 sm:p-5 dark:border-neutral-800";

type Person = { id: string; name: string; email: boolean; phone: boolean };
type Texting = { ready: boolean; reason: string };

/** "Who's making the mock draft?": yourself, or send someone a link. */
export function WhoMakesIt({
  leagueSlug,
  seasonSlug,
  people,
  texting,
  selfHref,
}: {
  leagueSlug: string;
  seasonSlug: string;
  /** League players with an email (or a phone, once texting is on), to pick from */
  people: Person[];
  /** Whether texts can go out (Twilio campaign approved) */
  texting: Texting;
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
          <span className="block font-semibold">Myself</span>
        </Link>
        <button
          type="button"
          onClick={() => setSending(true)}
          className={`rounded-xl border p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 ${
            sending ? "border-emerald-500" : "border-neutral-300 dark:border-neutral-700"
          }`}
        >
          <span className="block font-semibold">Someone else</span>
        </button>
      </div>
      {sending && <ShareForm leagueSlug={leagueSlug} seasonSlug={seasonSlug} people={people} texting={texting} />}
    </div>
  );
}

const field = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900";

function ShareForm({
  leagueSlug,
  seasonSlug,
  people,
  texting,
}: {
  leagueSlug: string;
  seasonSlug: string;
  people: Person[];
  texting: Texting;
}) {
  const router = useRouter();
  const [playerId, setPlayerId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [byEmail, setByEmail] = useState(true);
  const [byText, setByText] = useState(texting.ready);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof shareMockDraft>> | null>(null);
  const [pending, start] = useTransition();
  const person = people.find((p) => p.id === playerId);
  // What this person can be reached by
  const canEmail = person ? person.email : !!email.trim();
  const canText = texting.ready && (person ? person.phone : !!phone.trim());
  const willEmail = byEmail && canEmail;
  const willText = byText && canText;

  if (result) {
    // Sent (or tried): show how it went, then on to the "Shared with …" view
    return (
      <div className={card}>
        <p className="font-medium">Shared.</p>
        <ul className="space-y-1 text-sm">
          {result.emailed && <li className="text-emerald-700 dark:text-emerald-400">✓ Emailed {result.emailed}</li>}
          {result.texted && <li className="text-emerald-700 dark:text-emerald-400">✓ Texted {result.texted}</li>}
          {result.emailError && <li className="text-red-600 dark:text-red-400">Email: {result.emailError}</li>}
          {result.textError && <li className="text-red-600 dark:text-red-400">Text: {result.textError}</li>}
        </ul>
        {(result.emailError || result.textError) && (
          <p className="text-sm text-neutral-500">You can copy their link on the next screen and send it yourself.</p>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            // Their mock is the official one now: see it in the Mock drafts list
            onClick={() => router.push(`/${leagueSlug}/admin/seasons/${seasonSlug}/mock-drafts`)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={card}>
      <p className="text-sm text-neutral-500">
        They get a link to make their own mock draft, and it becomes the official one everyone sees on the board (live, as they make it). It
        stays editable until the draft is locked.
      </p>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">A player in the league</span>
        <select
          value={playerId}
          onChange={(e) => {
            setPlayerId(e.target.value);
            if (e.target.value) {
              setEmail("");
              setPhone("");
            }
          }}
          className={field}
        >
          <option value="">Choose a player…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div className={`grid gap-3 ${texting.ready ? "sm:grid-cols-2" : ""}`}>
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
            className={field}
          />
        </label>
        {texting.ready && (
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Or a mobile number</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (e.target.value) setPlayerId("");
              }}
              placeholder="516-555-0123"
              className={field}
            />
          </label>
        )}
      </div>
      <fieldset className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <legend className="sr-only">Send by</legend>
        <label className={`flex items-center gap-2 ${canEmail ? "" : "opacity-50"}`}>
          <input
            type="checkbox"
            checked={willEmail}
            disabled={!canEmail}
            onChange={(e) => setByEmail(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          Email{person && !person.email && " (no email on file)"}
        </label>
        <label className={`flex items-center gap-2 ${canText ? "" : "opacity-50"}`}>
          <input
            type="checkbox"
            checked={willText}
            disabled={!canText}
            onChange={(e) => setByText(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          Text
          {!texting.ready ? (
            <span className="text-xs text-neutral-500">(not available yet)</span>
          ) : (
            person && !person.phone && " (no phone on file)"
          )}
        </label>
      </fieldset>
      {!texting.ready && <p className="text-xs text-neutral-500">Texting: {texting.reason}</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={pending || (!willEmail && !willText)}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await shareMockDraft(leagueSlug, seasonSlug, {
                ...(playerId ? { playerId } : { email, phone }),
                byEmail: willEmail,
                byText: willText,
              });
              if (r.error) setError(r.error);
              else setResult(r);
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
