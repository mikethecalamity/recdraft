"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useTransition, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/types";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

/** Lets SubmitButton show "Saving…" for ActionForm (which submits without a native form action). */
const Pending = createContext<boolean | null>(null);

/**
 * A form wired to a server action, showing its error or success message.
 * Fields keep what was typed after saving (React would otherwise reset them to
 * the values the page loaded with, which looks like the save didn't stick).
 * `resetOnSuccess` clears them after a successful save instead (e.g. invites, passwords).
 */
export function ActionForm({
  action,
  children,
  className = "space-y-4",
  resetOnSuccess = false,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    start(() => formAction(data));
  }

  useEffect(() => {
    if (resetOnSuccess && state?.message && !state.error) form.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <Pending.Provider value={pending}>
      <form ref={form} onSubmit={onSubmit} className={className}>
        {children}
        {state?.error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </p>
        )}
        {state?.message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p>}
      </form>
    </Pending.Provider>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  name,
  value,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger";
  name?: string;
  value?: string;
}) {
  const fromForm = useContext(Pending);
  const status = useFormStatus();
  const pending = fromForm ?? status.pending;
  const styles = {
    primary: "bg-emerald-600 text-white hover:bg-emerald-700",
    secondary: "border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800",
    danger: "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950",
  }[variant];
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50 ${styles}`}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}
