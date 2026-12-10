"use client";

import { useEffect, useRef, useState } from "react";
import { HexColorInput, HexColorPicker } from "react-colorful";

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHEX: string }> };

/**
 * Swatch that opens a color picker with a hex box (the browser's built-in picker
 * always opens in RGB). Includes an eyedropper where the browser supports one.
 */
export function ColorPicker({ value, onChange, label }: { value: string; onChange: (hex: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [eyeDropper, setEyeDropper] = useState<EyeDropperCtor | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    // Detected after mount: the server can't know which browser this is
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ctor) setEyeDropper(() => ctor);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function pick() {
    if (!eyeDropper) return;
    try {
      const { sRGBHEX } = await new eyeDropper().open();
      onChange(sRGBHEX.toLowerCase());
    } catch {
      // cancelled
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="block h-10 w-10 rounded-lg border border-neutral-300 p-0.5 dark:border-neutral-700"
      >
        <span className="block h-full w-full rounded-md" style={{ backgroundColor: value }} />
      </button>

      {open && (
        <div className="absolute left-0 top-12 z-20 w-56 space-y-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          <HexColorPicker color={value} onChange={onChange} style={{ width: "100%", height: 160 }} />
          <div className="flex items-center gap-2">
            {eyeDropper && (
              <button
                type="button"
                onClick={pick}
                aria-label="Pick a color from the screen"
                title="Pick a color from the screen"
                className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m14 7 3 3M5 19l1-4 9-9a2.1 2.1 0 0 1 3 3l-9 9-4 1Z" />
                </svg>
              </button>
            )}
            <span className="h-8 w-8 shrink-0 rounded-full border border-neutral-300 dark:border-neutral-700" style={{ backgroundColor: value }} />
            <label className="flex flex-1 items-center rounded-lg border border-neutral-300 px-2 dark:border-neutral-700">
              <span className="text-neutral-400">#</span>
              <HexColorInput
                color={value}
                onChange={onChange}
                aria-label="Hex color"
                className="w-full bg-transparent py-1.5 pl-1 font-mono uppercase outline-none"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
