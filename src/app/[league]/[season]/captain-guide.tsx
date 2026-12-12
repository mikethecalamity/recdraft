"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const OPEN = "recdraft:open-captain-guide";
/** Where each part starts in captain-guide.mp4 (seconds) */
const CHAPTERS = [
  { label: "Before the draft", at: 0 },
  { label: "Draft night", at: 107.4 },
  { label: "After the draft", at: 189.9 },
];
const ASKED = "recdraft:captain-guide-asked";

/** "Watch the captain guide" link: opens the guide wherever <CaptainGuide /> is on the page. */
export function CaptainGuideLink({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN))}
      className={`font-medium text-emerald-700 hover:underline dark:text-emerald-400 ${className}`}
    >
      ▶ Watch the captain guide
    </button>
  );
}

/**
 * The 4-minute captain guide video. Captains are asked once per visit whether they'd like
 * to watch it, until they tick "Don't show this again" (saved on their account, so it
 * holds on every device).
 */
export function CaptainGuide() {
  const [open, setOpen] = useState<"ask" | "play" | null>(null);
  const [dontShow, setDontShow] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(0);
  const chapter = CHAPTERS.findLastIndex((c) => now >= c.at - 0.5);
  const jump = (at: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = at;
    void v.play().catch(() => {});
  };

  useEffect(() => {
    const show = () => setOpen("play");
    window.addEventListener(OPEN, show);
    let cancelled = false;
    (async () => {
      try {
        if (sessionStorage.getItem(ASKED)) return;
      } catch {}
      const { data } = await createClient().auth.getUser();
      if (!cancelled && data.user && !data.user.user_metadata?.hide_captain_guide) setOpen((o) => o ?? "ask");
    })();
    return () => {
      cancelled = true;
      window.removeEventListener(OPEN, show);
    };
  }, []);

  function close() {
    video.current?.pause();
    setOpen(null);
    try {
      sessionStorage.setItem(ASKED, "1");
    } catch {}
    if (dontShow) void createClient().auth.updateUser({ data: { hide_captain_guide: true } });
  }

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  });

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Captain guide"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        {open === "ask" ? (
          <div className="space-y-2">
            <h2 className="text-lg font-bold">New to RecDraft?</h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Watch the 4-minute guide for captains: what to do before the draft, on draft night, and after.
            </p>
          </div>
        ) : (
          <video
            ref={video}
            controls
            autoPlay
            playsInline
            preload="metadata"
            poster="/guide/captain-guide.jpg"
            onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
            className="mx-auto max-h-[62vh] w-full rounded-xl bg-black"
          >
            <source src="/guide/captain-guide.mp4" type="video/mp4" />
            {/* Captions are off until turned on with the player's CC button */}
            <track kind="captions" src="/guide/captain-guide.vtt" srcLang="en" label="English" />
            <track kind="chapters" src="/guide/captain-guide-chapters.vtt" srcLang="en" label="Chapters" />
          </video>
        )}
        {open === "play" && (
          // Chapters: jump straight to a part
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Chapters">
            {CHAPTERS.map((c, i) => (
              <button
                key={c.label}
                type="button"
                onClick={() => jump(c.at)}
                aria-current={i === chapter ? "true" : undefined}
                className={`rounded-lg border px-2 py-1.5 text-left text-xs leading-tight ${
                  i === chapter
                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-neutral-300 hover:border-emerald-500 dark:border-neutral-700"
                }`}
              >
                <span className="block text-neutral-500">Part {i + 1}</span>
                <span className="font-medium">{c.label}</span>
              </button>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
          <input
            type="checkbox"
            checked={dontShow}
            onChange={(e) => setDontShow(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          Don&apos;t show this again
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={close} className="rounded-lg px-4 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            {open === "ask" ? "Not now" : "Close"}
          </button>
          {open === "ask" && (
            <button
              type="button"
              onClick={() => setOpen("play")}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              ▶ Watch the guide
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
