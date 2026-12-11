import type { ReactNode } from "react";

/** Simple headed sections for the Terms and Privacy pages. */
export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
