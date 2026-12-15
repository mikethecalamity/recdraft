"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Guide } from "@/lib/guides";

/**
 * A guide video with captions (off until CC is turned on), buttons that jump to each part, and a
 * playback speed (1×, 1.25×, 1.5×, 2×) and a Captions on/off switch, both remembered for every guide video.
 */
export const GuideVideo = forwardRef<{ pause: () => void }, { guide: Guide; autoPlay?: boolean; className?: string }>(function GuideVideo(
  { guide, autoPlay = false, className = "" },
  ref,
) {
  const video = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => ({ pause: () => video.current?.pause() }));
  const [now, setNow] = useState(0);
  const [speed, setSpeed] = useState(1);
  // The speed they picked last time (any guide video)
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("recdraft:video-speed"));
      if (SPEEDS.includes(saved)) setSpeed(saved);
    } catch {}
  }, []);
  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed]);
  // Captions: off unless turned on (here or in the player's own CC menu, which this follows)
  const [cc, setCc] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem("recdraft:video-captions") === "on") setCc(true);
    } catch {}
  }, []);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const track = () => [...v.textTracks].find((t) => t.kind === "captions" || t.kind === "subtitles");
    const apply = () => {
      const t = track();
      if (t) t.mode = cc ? "showing" : "hidden";
    };
    apply();
    const follow = () => {
      const t = track();
      if (t && (t.mode === "showing") !== cc) setCc(t.mode === "showing");
    };
    v.textTracks.addEventListener("addtrack", apply);
    v.textTracks.addEventListener("change", follow);
    return () => {
      v.textTracks.removeEventListener("addtrack", apply);
      v.textTracks.removeEventListener("change", follow);
    };
  }, [cc]);
  const pickCc = (on: boolean) => {
    setCc(on);
    try {
      window.localStorage.setItem("recdraft:video-captions", on ? "on" : "off");
    } catch {}
  };
  const pickSpeed = (x: number) => {
    setSpeed(x);
    try {
      window.localStorage.setItem("recdraft:video-speed", String(x));
    } catch {}
  };
  const chapter = guide.chapters.findLastIndex((c) => now >= c.at - 0.5);
  const jump = (at: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = at;
    void v.play().catch(() => {});
  };
  return (
    <div className="space-y-2">
      <video
        ref={video}
        controls
        autoPlay={autoPlay}
        playsInline
        preload="metadata"
        poster={guide.poster}
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        // Loading the video resets its speed: put it back
        onLoadedMetadata={(e) => (e.currentTarget.playbackRate = speed)}
        className={`mx-auto w-full rounded-xl bg-black ${className}`}
      >
        <source src={guide.video} type="video/mp4" />
        <track kind="captions" src={guide.captions} srcLang="en" label="English" />
        {guide.chapterFile && <track kind="chapters" src={guide.chapterFile} srcLang="en" label="Chapters" />}
      </video>
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-500">Captions</span>
          <div
            className="inline-flex rounded-full border border-neutral-300 p-0.5 dark:border-neutral-700"
            role="radiogroup"
            aria-label="Captions"
          >
            {([false, true] as const).map((on) => (
              <button
                key={String(on)}
                type="button"
                role="radio"
                aria-checked={cc === on}
                onClick={() => pickCc(on)}
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                  cc === on
                    ? "bg-emerald-600 text-white"
                    : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                {on ? "On" : "Off"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-500">Speed</span>
          <div
            className="inline-flex rounded-full border border-neutral-300 p-0.5 dark:border-neutral-700"
            role="radiogroup"
            aria-label="Playback speed"
          >
            {SPEEDS.map((x) => (
              <button
                key={x}
                type="button"
                role="radio"
                aria-checked={speed === x}
                onClick={() => pickSpeed(x)}
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums transition-colors ${
                  speed === x
                    ? "bg-emerald-600 text-white"
                    : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                {x}×
              </button>
            ))}
          </div>
        </div>
      </div>
      {guide.chapters.length > 1 && (
        <div
          className={`grid gap-1.5`}
          style={{ gridTemplateColumns: `repeat(${guide.chapters.length}, minmax(0, 1fr))` }}
          role="group"
          aria-label="Chapters"
        >
          {guide.chapters.map((c, i) => (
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
    </div>
  );
});

const SPEEDS = [1, 1.25, 1.5, 2];
