"use client";

import { Icon } from "@/components/icon";
import { useEffect, useRef, useState } from "react";
import { GuideVideo } from "@/components/guide-video";
import { guide } from "@/lib/guides";
import { createClient } from "@/lib/supabase/client";

const OPEN = "recdraft:open-captain-guide";
const ASKED = "recdraft:captain-guide-asked";

/** "Watch the captain guide" link: opens the guide wherever <CaptainGuide /> is on the page. */
export function CaptainGuideLink() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN))}
      title="Watch the captain guide"
      className="shrink-0 whitespace-nowrap rounded-full border border-emerald-500 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
    >
      <Icon name="play" /> Guide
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
  const video = useRef<{ pause: () => void }>(null);

  useEffect(() => {
    const show = () => setOpen("play");
    window.addEventListener(OPEN, show);
    let cancelled = false;
    (async () => {
      try {
        if (sessionStorage.getItem(ASKED)) return;
      } catch {}
      // The session this browser already has, not a call to Supabase on every visit (a dozen captains opening their
      // boards at once made the sign-in service the bottleneck in the Dec 20 stress test). "Don't show this again"
      // ticked on another device takes effect at this browser's next token refresh.
      const { data } = await createClient().auth.getSession();
      const user = data.session?.user;
      if (!cancelled && user && !user.user_metadata?.hide_captain_guide) setOpen((o) => o ?? "ask");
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
          <GuideVideo ref={video} guide={guide("captain")!} autoPlay className="max-h-[62vh]" />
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
              <Icon name="play" /> Watch the guide
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
