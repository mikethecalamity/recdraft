"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { invitePersonalMock, openMyOwnMock, personalMockLink, removePersonalMock, resendPersonalMock } from "../../actions";

type Person = { id: string; name: string; email: boolean; phone: boolean };
type Texting = { ready: boolean; reason: string };
const field = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900";
const smallButton =
  "rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800";

/** "Make my own mock" (Ⓐ) for admins */
export function MakeMyOwn({ leagueSlug, seasonSlug, has }: { leagueSlug: string; seasonSlug: string; has: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await openMyOwnMock(leagueSlug, seasonSlug);
            if (r?.error) setError(r.error);
          })
        }
        className={smallButton}
      >
        Ⓐ {has ? "Open my own mock" : "Make my own mock"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

/** Share (a read-only link) · Resend link (invited people: their editable link, by email or text) · Remove */
export function PersonalMockActions({
  leagueSlug,
  seasonSlug,
  id,
  name,
  invited,
}: {
  leagueSlug: string;
  seasonSlug: string;
  id: string;
  name: string;
  invited: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      <button
        type="button"
        onClick={() =>
          start(async () => {
            const r = await personalMockLink(leagueSlug, seasonSlug, id);
            if (!r.link) return setNote(r.error ?? "Couldn't make a link.");
            // The phone's share sheet; on a computer, copy it
            if (navigator.share) {
              try {
                await navigator.share({ title: `${name}: mock draft`, url: r.link });
                return;
              } catch (e) {
                if ((e as Error).name === "AbortError") return;
              }
            }
            try {
              await navigator.clipboard.writeText(r.link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              window.prompt("Copy this link:", r.link);
            }
          })
        }
        title="A read-only link anyone can open"
        className="text-emerald-700 hover:underline dark:text-emerald-400"
      >
        {copied ? "Link copied ✓" : "Share"}
      </button>
      {invited && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            confirm(`Send ${name} their mock draft link again?`) &&
            start(async () => {
              const r = await resendPersonalMock(leagueSlug, seasonSlug, id);
              setNote(
                r.error ??
                  ([
                    r.emailed && `Emailed ${r.emailed}`,
                    r.texted && `Texted ${r.texted}`,
                    r.emailError && `Email: ${r.emailError}`,
                    r.textError && `Text: ${r.textError}`,
                  ]
                    .filter(Boolean)
                    .join(" · ") ||
                    "Sent"),
              );
            })
          }
          className="text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-400"
        >
          Resend link
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          confirm(`Remove ${name}'s mock draft? Their link stops working.`) &&
          start(async () => {
            await removePersonalMock(leagueSlug, seasonSlug, id);
          })
        }
        className="text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
      >
        Remove
      </button>
      {note && <span className="basis-full text-right text-xs text-neutral-500">{note}</span>}
    </span>
  );
}

/** Invite someone who isn't a captain to make their own private mock draft */
export function InvitePersonalMock({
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
  const [open, setOpen] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [byEmail, setByEmail] = useState(true);
  const [byText, setByText] = useState(texting.ready);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof invitePersonalMock>> | null>(null);
  const [pending, start] = useTransition();
  const person = people.find((p) => p.id === playerId);
  const canEmail = person ? person.email : !!email.trim();
  const canText = texting.ready && (person ? person.phone : !!phone.trim());
  const willEmail = byEmail && canEmail;
  const willText = byText && canText;
  const reset = () => {
    setPlayerId("");
    setName("");
    setEmail("");
    setPhone("");
    setResult(null);
    setError(null);
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={smallButton}>
        + Invite someone
      </button>
    );
  }
  if (result) {
    return (
      <div className="w-full space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <p className="font-medium">Invited.</p>
        <ul className="space-y-1 text-sm">
          {result.emailed && <li className="text-emerald-700 dark:text-emerald-400">✓ Emailed {result.emailed}</li>}
          {result.texted && <li className="text-emerald-700 dark:text-emerald-400">✓ Texted {result.texted}</li>}
          {result.emailError && <li className="text-red-600 dark:text-red-400">Email: {result.emailError}</li>}
          {result.textError && <li className="text-red-600 dark:text-red-400">Text: {result.textError}</li>}
        </ul>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={reset} className={smallButton}>
            Invite another
          </button>
          <button
            type="button"
            onClick={() => {
              reset();
              setOpen(false);
              router.refresh();
            }}
            className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Done
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="w-full space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <p className="text-sm text-neutral-500">
        They get a personal link to make their own private mock draft (only they and admins see it). It counts toward xRank, a bit less than
        captains&apos; and admins&apos; mocks, and closes when the draft starts.
      </p>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">A player in the league</span>
        <select
          value={playerId}
          onChange={(e) => {
            setPlayerId(e.target.value);
            if (e.target.value) {
              setName("");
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
      {!playerId && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Or someone else</p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Their name"
            aria-label="Their name"
            className={field}
          />
          <div className={`grid gap-3 ${texting.ready ? "sm:grid-cols-2" : ""}`}>
            <input
              type="email"
              value={email}
              autoCapitalize="none"
              onChange={(e) => setEmail(e.target.value)}
              placeholder="someone@example.com"
              aria-label="Email"
              className={field}
            />
            {texting.ready && (
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="516-555-0123"
                aria-label="Mobile number"
                className={field}
              />
            )}
          </div>
        </div>
      )}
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
            <span className="text-xs text-neutral-500"> (not available yet)</span>
          ) : (
            person && !person.phone && " (no phone on file)"
          )}
        </label>
      </fieldset>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className={smallButton}>
          Cancel
        </button>
        <button
          type="button"
          disabled={pending || (!willEmail && !willText)}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await invitePersonalMock(leagueSlug, seasonSlug, {
                ...(playerId ? { playerId } : { name, email, phone }),
                byEmail: willEmail,
                byText: willText,
              });
              if (r.error) setError(r.error);
              else setResult(r);
            })
          }
          className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send invite"}
        </button>
      </div>
    </div>
  );
}
