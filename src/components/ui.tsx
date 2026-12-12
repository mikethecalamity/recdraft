import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

const inputClass = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`${inputClass} ${props.className ?? ""}`}>
      {children}
    </select>
  );
}

export function Checkbox({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" {...props} className="mt-1 h-4 w-4 accent-emerald-600" />
      <span>
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      </span>
    </label>
  );
}

/** A setting that isn't built yet: greyed out, can't be ticked, marked "Coming soon". */
export function ComingSoon({ label, hint }: { label: string; hint?: string }) {
  return (
    <label className="flex cursor-not-allowed items-start gap-3 opacity-60" title="Coming soon">
      <input type="checkbox" disabled className="mt-1 h-4 w-4" />
      <span>
        <span className="text-sm font-medium">
          {label}{" "}
          <span className="ml-1 rounded-full bg-neutral-200 px-2 py-0.5 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            Coming soon
          </span>
        </span>
        {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Radio({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="radio" {...props} className="mt-1 h-4 w-4 accent-emerald-600" />
      <span>
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-neutral-200 p-4 sm:p-6 dark:border-neutral-800">
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Page({
  title,
  back,
  actions,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  /** Shown at the right end of the title line */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      {back && (
        <a href={back.href} className="text-sm text-neutral-500 hover:underline">
          ← {back.label}
        </a>
      )}
      {actions ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{title}</h1>
          {actions}
        </div>
      ) : (
        <h1 className="text-2xl font-bold">{title}</h1>
      )}
      {children}
    </main>
  );
}
