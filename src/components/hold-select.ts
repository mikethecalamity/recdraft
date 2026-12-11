"use client";

import { TouchSensor, type TouchSensorOptions } from "@dnd-kit/core";
import { useRef, type TouchEvent } from "react";
import { buzz } from "./undo-toast";

/** How long to hold a finger on something to select it. */
export const TOUCH_HOLD_MS = 400;

/**
 * Touch dragging that only starts on an element that's already selected
 * (data-selected="true"). On phones you first hold to select, then press again
 * and drag, so scrolling past a list can never move anything by accident.
 */
export class SelectedTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent, currentTarget }: TouchEvent, { onActivation }: TouchSensorOptions) => {
        if (nativeEvent.touches.length > 1) return false;
        if ((currentTarget as HTMLElement).dataset.selected !== "true") return false;
        onActivation?.({ event: nativeEvent });
        return true;
      },
    },
  ];
}

/** Hold-to-select for touch: calls onHold after TOUCH_HOLD_MS if the finger stays put. */
export function useHold(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      start.current = { x: t.clientX, y: t.clientY };
      cancel();
      timer.current = setTimeout(() => {
        buzz();
        onHold();
      }, TOUCH_HOLD_MS);
    },
    onTouchMove: (e: TouchEvent) => {
      const t = e.touches[0];
      // Moving more than a few pixels means scrolling: don't select
      if (start.current && Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > 8) cancel();
    },
    onTouchEnd: cancel,
    onTouchCancel: cancel,
    // No long-press menu (copy/share) while holding
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** Runs both handlers (ours and the drag library's) for the same event. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- the drag library types its listeners as Function
export function mergeHandlers(a: Record<string, Function> | undefined, b: Record<string, (e: never) => void>): Record<string, (e: never) => void> {
  const out: Record<string, (e: never) => void> = { ...(a as Record<string, (e: never) => void>) };
  for (const [key, fn] of Object.entries(b)) {
    const first = out[key];
    out[key] = first ? (e: never) => (first(e), fn(e)) : fn;
  }
  return out;
}
