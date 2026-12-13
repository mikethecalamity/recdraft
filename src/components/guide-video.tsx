"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import type { Guide } from "@/lib/guides";

/** A guide video with captions (off until CC is turned on) and buttons that jump to each part. */
export const GuideVideo = forwardRef<{ pause: () => void }, { guide: Guide; autoPlay?: boolean; className?: string }>(function GuideVideo(
  { guide, autoPlay = false, className = "" },
  ref,
) {
  const video = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => ({ pause: () => video.current?.pause() }));
  const [now, setNow] = useState(0);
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
        className={`mx-auto w-full rounded-xl bg-black ${className}`}
      >
        <source src={guide.video} type="video/mp4" />
        <track kind="captions" src={guide.captions} srcLang="en" label="English" />
        {guide.chapterFile && <track kind="chapters" src={guide.chapterFile} srcLang="en" label="Chapters" />}
      </video>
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
