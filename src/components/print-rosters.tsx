"use client";

import { useEffect, useRef, useState } from "react";

/** "Print rosters ▾": save the team list as a PNG, GIF or PDF, or open the print dialog. */
export function PrintRosters({ href, className, title }: { href: string; className?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  // The image in a hidden frame, printed once it has loaded
  const print = () => {
    setOpen(false);
    setPrinting(true);
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.srcdoc = `<!doctype html><html><head><title>Rosters</title><style>@page{size:letter landscape;margin:0.25in}html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100vh;object-fit:contain;display:block}</style></head><body><img src="${href}?as=print"></body></html>`;
    frame.onload = () => {
      const img = frame.contentDocument?.querySelector("img");
      const go = () => {
        setPrinting(false);
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        setTimeout(() => frame.remove(), 60_000);
      };
      if (img?.complete) go();
      else img?.addEventListener("load", go);
      img?.addEventListener("error", () => {
        setPrinting(false);
        frame.remove();
      });
    };
    document.body.appendChild(frame);
  };
  const item =
    "block w-full px-3 py-2 text-left text-sm text-neutral-900 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800";

  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        {printing ? "Getting it ready…" : "Print rosters ▾"}
      </button>
      {open && (
        <span
          role="menu"
          className="absolute left-0 top-full z-30 mt-1 block w-44 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 font-normal shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
        >
          {(["png", "gif", "pdf"] as const).map((f) => (
            <a key={f} role="menuitem" href={`${href}?as=${f}`} download onClick={() => setOpen(false)} className={item}>
              As {f.toUpperCase()}
            </a>
          ))}
          <button type="button" role="menuitem" onClick={print} className={`${item} border-t border-neutral-200 dark:border-neutral-800`}>
            Print…
          </button>
        </span>
      )}
    </span>
  );
}
