"use client";

import { Icon } from "@/components/icon";
import { useUndoLater } from "@/components/undo-later";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  invitePersonalMock,
  openMyOwnMock,
  personalMockLink,
  promotePersonalMock,
  unsetOfficialMock,
  removePersonalMock,
  resendPersonalMock,
  setPersonalMockTrusted,
} from "../../personal-mock-actions";

type Person = { id: string; name: string; email: boolean; phone: boolean };
type Texting = { ready: boolean; reason: string };
const field = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900";
const smallButton =
  "rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800";

/** "Make my own mock" (Ⓐ) for admins */
export function MakeMyOwn({ leagueSlug, seasonSlug }: { leagueSlug: string; seasonSlug: string }) {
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
        Ⓐ Make mock draft
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

/** Actions ▾ for one of Others' mocks: Share, Resend link, Promote, Trusted, Delete */
export function PersonalMockActions({
  leagueSlug,
  seasonSlug,
  id,
  name,
  resendable,
  open,
  official,
  trustable,
  trusted,
}: {
  leagueSlug: string;
  seasonSlug: string;
  id: string;
  name: string;
  /** An invited person with an email or phone: Resend link */
  resendable: boolean;
  /** Before the draft is locked */
  open: boolean;
  official: boolean;
  /** Invited people and guests (admins' own already count fully) */
  trustable: boolean;
  trusted: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const { later } = useUndoLater();
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  const run = (fn: () => Promise<string | null | void>) => {
    setMenu(false);
    start(async () => {
      const r = await fn();
      if (r) setNote(r);
    });
  };
  const item =
    "block w-full px-3 py-2 text-left text-sm hover:bg-neutral-100 disabled:cursor-default disabled:text-neutral-400 disabled:hover:bg-transparent dark:hover:bg-neutral-800";

  const share = async () => {
    const r = await personalMockLink(leagueSlug, seasonSlug, id);
    if (!r.link) return r.error ?? "Couldn't make a link.";
    if (navigator.share) {
      try {
        await navigator.share({ title: `${name}: mock draft`, url: r.link });
        return null;
      } catch (e) {
        if ((e as Error).name === "AbortError") return null;
      }
    }
    try {
      await navigator.clipboard.writeText(r.link);
      return "Read-only link copied ✓";
    } catch {
      window.prompt("Copy this link:", r.link);
      return null;
    }
  };

  return (
    <div ref={ref} className="relative flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        aria-haspopup="menu"
        aria-expanded={menu}
        onClick={() => setMenu((m) => !m)}
        className="rounded-lg border border-neutral-300 px-2.5 py-1 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        {pending ? "…" : "Actions ▾"}
      </button>
      {menu && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-60 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
        >
          <button type="button" role="menuitem" className={item} onClick={() => run(share)}>
            Share <Icon name="share" />
            <span className="block text-xs text-neutral-500">A read-only link anyone can open</span>
          </button>
          {resendable && open && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() =>
                confirm(`Send ${name} their mock draft link again?`) &&
                run(async () => {
                  const r = await resendPersonalMock(leagueSlug, seasonSlug, id);
                  return (
                    r.error ??
                    ([
                      r.emailed && `Emailed ${r.emailed}`,
                      r.texted && `Texted ${r.texted}`,
                      r.emailError && `Email: ${r.emailError}`,
                      r.textError && `Text: ${r.textError}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") ||
                      "Sent")
                  );
                })
              }
            >
              Resend link<span className="block text-xs text-neutral-500">Their editable link, by email or text</span>
            </button>
          )}
          {official
            ? open && (
                <button
                  type="button"
                  role="menuitem"
                  className={item}
                  onClick={() =>
                    confirm("Unset this as the official mock draft? The board shows no official mock until you pick another.") &&
                    run(async () => (await unsetOfficialMock(leagueSlug, seasonSlug, id)).error ?? null)
                  }
                >
                  Unset as official mock draft
                </button>
              )
            : open && (
                <button
                  type="button"
                  role="menuitem"
                  className={item}
                  onClick={() =>
                    confirm(`Make the mock by ${name} the official one? The board shows it from now on, as they keep editing it.`) &&
                    run(async () => (await promotePersonalMock(leagueSlug, seasonSlug, id)).error ?? null)
                  }
                >
                  Promote to official mock draft
                </button>
              )}
          {trustable && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => run(async () => (await setPersonalMockTrusted(leagueSlug, seasonSlug, id, !trusted)).error ?? null)}
            >
              {trusted ? "Unmark as trusted" : "Mark as trusted"}
              <span className="block text-xs text-neutral-500">
                {trusted ? "Back to half weight in xRank" : "Counts fully toward xRank, like a captain's"}
              </span>
            </button>
          )}
          <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" />
          <button
            type="button"
            role="menuitem"
            className={`${item} text-red-600 dark:text-red-400`}
            onClick={() => {
              if (
                official &&
                !confirm("It's the official mock draft, so the board won't show an official mock until you pick another. Delete it?")
              )
                return;
              setMenu(false);
              // Hidden right away with an Undo bar; really deleted (and its link stops working) once the bar goes away
              later(id, `Deleted the mock draft by ${name}`, () => removePersonalMock(leagueSlug, seasonSlug, id));
            }}
          >
            Delete
          </button>
        </div>
      )}
      {note && <span className="mt-1 text-right text-xs text-neutral-500">{note}</span>}
    </div>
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
