"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { WithTrophies } from "./trophy";

/**
 * A number with the details behind it: hover (computers) or tap (phones) shows a small list,
 * like the seasons behind "3 times". Dotted underline so people know it opens.
 */
export function Tip({ lines, children, align = "right" }: { lines?: string[]; children: ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  if (!lines?.length) return <>{children}</>;
  return (
    <span ref={ref} className="group relative inline-flex">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="cursor-help underline decoration-neutral-400 decoration-dotted underline-offset-4"
      >
        {children}
      </button>
      <span
        role="tooltip"
        className={`absolute top-full z-30 mt-1 w-max min-w-32 max-w-64 rounded-lg bg-neutral-900 px-3 py-2 text-left text-xs font-normal text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900 ${
          align === "right" ? "right-0" : "left-0"
        } ${open ? "block" : "hidden group-hover:block"}`}
      >
        <span className="block max-h-56 space-y-0.5 overflow-y-auto">
          {lines.map((l, i) => (
            <span key={i} className="block whitespace-pre">
              <WithTrophies text={l} />
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}
