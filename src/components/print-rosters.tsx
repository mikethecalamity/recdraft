"use client";

import { useEffect, useRef, useState } from "react";

/** "Print rosters ▾": save the team list as a PNG, GIF or PDF, or open the print dialog. */
export function PrintRosters({
  href,
  className,
  title,
  embeddable = false,
  boardHref,
  embedHref,
  label = "Print rosters",
}: {
  href: string;
  className?: string;
  title?: string;
  /** Public seasons: an image other sites can show (it stays up to date); private ones show it greyed out */
  embeddable?: boolean;
  /** Where clicking the embedded image goes (default: this season's board) */
  boardHref?: string;
  /** The embedded image's address (default: this one) */
  embedHref?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [embed, setEmbed] = useState(false);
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
        {printing ? "Getting it ready…" : `${label} ▾`}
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
          <button
            type="button"
            role="menuitem"
            disabled={!embeddable}
            onClick={() => {
              setOpen(false);
              setEmbed(true);
            }}
            className={`${item} disabled:cursor-default disabled:text-neutral-400 disabled:hover:bg-transparent`}
          >
            Embed…
            {!embeddable && <span className="block text-xs">Only for public leagues and seasons</span>}
          </button>
        </span>
      )}
      {embed && (
        <EmbedCode href={embedHref ?? href} boardHref={boardHref ?? href.replace(/\/rosters$/, "")} onClose={() => setEmbed(false)} />
      )}
    </span>
  );
}

/** The code to put the rosters on another website (it shows the latest rosters) */
function EmbedCode({ href, boardHref, onClose }: { href: string; boardHref: string; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const origin = window.location.origin;
  const image = `${origin}${href}?as=embed`;
  const code = `<a href="${origin}${boardHref}"><img src="${image}" alt="Team rosters" width="800" style="width:100%;max-width:800px;height:auto"></a>`;
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      window.prompt("Copy this:", text);
    }
  };
  const box =
    "block w-full rounded-lg border border-neutral-300 bg-neutral-50 p-2 font-mono text-xs dark:border-neutral-700 dark:bg-neutral-950";
  const btn =
    "rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";
  return (
    <span className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 font-normal sm:items-center" onClick={onClose}>
      <span
        role="dialog"
        aria-label="Embed rosters"
        onClick={(e) => e.stopPropagation()}
        className="block w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-left text-neutral-900 shadow-xl dark:bg-neutral-900 dark:text-neutral-100"
      >
        <span className="block text-lg font-bold">Embed the rosters</span>
        <span className="block text-sm text-neutral-500">
          Paste this into your league&apos;s website. It shows the rosters as they are now, trades included, and links to the board.
        </span>
        <textarea readOnly value={code} rows={4} onFocus={(e) => e.target.select()} className={box} />
        <span className="flex flex-wrap gap-2">
          <button type="button" onClick={() => copy("code", code)} className={btn}>
            {copied === "code" ? "Copied ✓" : "Copy code"}
          </button>
          <button type="button" onClick={() => copy("image", image)} className={btn}>
            {copied === "image" ? "Copied ✓" : "Copy image link"}
          </button>
          <button type="button" onClick={onClose} className="ml-auto px-3 py-1.5 text-sm text-neutral-500">
            Done
          </button>
        </span>
      </span>
    </span>
  );
}
