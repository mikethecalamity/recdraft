"use client";

import { useState, type ComponentProps } from "react";
import { CaptainsEditor } from "./captains-editor";

/**
 * Keeps the teams in the order they had when the page opened (sorted by captain name), so nothing
 * jumps around while captains are added or changed. Opening the page again sorts it fresh.
 */
export function CaptainsInOrder({ editorKey, initial, ...props }: ComponentProps<typeof CaptainsEditor> & { editorKey: string }) {
  const [order] = useState(() => initial.map((t) => t.key));
  const pos = new Map(order.map((k, i) => [k, i]));
  const teams = initial
    .map((t, i) => ({ t, at: pos.get(t.key) ?? order.length + i }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.t);
  return <CaptainsEditor key={editorKey} initial={teams} {...props} />;
}
