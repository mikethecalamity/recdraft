"use client";

import { SoundButton, usePickSound } from "@/components/pick-sound";
import { FullscreenButton } from "@/components/fullscreen-button";

/** Computers: the sound bell and full screen, in a row above the right-hand lines (phones have the bell up top) */
export function CornerButtons({
  captainView,
  showSound,
  sound,
}: {
  captainView: boolean;
  showSound: boolean;
  sound: ReturnType<typeof usePickSound>;
}) {
  return (
    <div className="mb-1 hidden items-center justify-end gap-2 sm:flex">
      {showSound && <SoundButton captain={captainView} {...sound} />}
      <FullscreenButton className="hidden h-9 w-9 md:flex" />
    </div>
  );
}
