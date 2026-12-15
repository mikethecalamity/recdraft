"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Draft-night sounds, made in the browser (no files):
 * - Big reveal (four notes up into a held chord) on the board for each pick
 * - Pop for a captain's own pick, and a chime when it becomes their turn
 *
 * The board (public, admins): Sound on / off, on by default.
 * Captain links: Off / My picks (default: just their pop) / All picks (big reveal for everyone else's too).
 * Browsers only play sound after the page is tapped once, so until then a small hint says so.
 */

type Mode = "off" | "mine" | "all";
const KEY = { board: "recdraft:sound:board", captain: "recdraft:sound:captain" };

let ctx: AudioContext | null = null;
function audio() {
  if (!ctx) {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!A) return null;
    ctx = new A();
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  return ctx;
}

function tone(c: AudioContext, f: number, start: number, dur: number, type: OscillatorType, vol: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime + 0.02 + start;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
  return { o, t };
}

const C5 = 523.25,
  E5 = 659.25,
  G5 = 783.99,
  C6 = 1046.5;

export function bigReveal() {
  const c = audio();
  if (!c) return;
  // A quick climb up the chord, then the top note rings (about 0.7s)
  [C5, E5, G5].forEach((f, i) => tone(c, f, i * 0.06, 0.2, "triangle", 0.25));
  tone(c, C6, 0.18, 0.5, "triangle", 0.28);
  tone(c, G5, 0.18, 0.45, "triangle", 0.1);
}

/** A captain's turn: a gentle two-note chime with a light woody marimba tap on each note */
export function chime() {
  const c = audio();
  if (!c) return;
  const note = (f: number, start: number) => {
    // The soft swell
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + 0.02 + start;
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + 1.5);
    // The marimba tap
    tone(c, f, start, 0.45, "sine", 0.14);
    tone(c, f * 4, start, 0.08, "sine", 0.028);
  };
  note(523.25, 0);
  note(659.25, 0.22);
}

export function pop() {
  const c = audio();
  if (!c) return;
  const { o, t } = tone(c, 600, 0, 0.14, "sine", 0.5);
  o.frequency.exponentialRampToValueAtTime(1200, t + 0.08);
}

/**
 * Plays the right sound when a new pick lands (not on the first load, not for an undo), and gives
 * the button its state. `lastPick` is the newest pick's number; `mine` says whether it's this captain's.
 */
export function usePickSound({
  captain,
  lastPick,
  myPicks = 0,
  myTurn = false,
  live,
}: {
  captain: boolean;
  lastPick: number;
  /** How many picks this captain's team has: going up means their pick went in (even if auto-filled picks land after it) */
  myPicks?: number;
  /** Captains: it's their pick now (a chime when that starts) */
  myTurn?: boolean;
  live: boolean;
}) {
  const key = captain ? KEY.captain : KEY.board;
  const fallback: Mode = captain ? "mine" : "all";
  const [mode, setMode] = useState<Mode>(fallback);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key) as Mode | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a browser-only setting after hydration
      if (saved === "off" || saved === "all" || (captain && saved === "mine")) setMode(saved);
    } catch {}
  }, [key, captain]);
  const choose = (m: Mode) => {
    setMode(m);
    try {
      window.localStorage.setItem(key, m);
    } catch {}
    if (m !== "off") {
      audio();
      setLocked(false);
    }
  };

  // Browsers need one tap before any sound: unlock on the first one
  useEffect(() => {
    const unlock = () => {
      audio();
      setLocked(false);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  const seen = useRef({ lastPick, myPicks });
  useEffect(() => {
    const before = seen.current;
    seen.current = { lastPick, myPicks };
    if (!live || lastPick <= before.lastPick || mode === "off") return;
    // Their own pick: the pop, even when other picks (like the draft's last forced ones) landed right after it
    const play = myPicks > before.myPicks ? pop : mode === "all" ? bigReveal : null;
    if (!play) return;
    const c = audio();
    if (!c || c.state !== "running") {
      // Sound isn't allowed until a tap: show the hint (after this render)
      const t = setTimeout(() => setLocked(true), 0);
      return () => clearTimeout(t);
    }
    play();
  }, [lastPick, myPicks, live, mode]);

  // Captains: a chime when their turn comes up (not on load, and only once per turn)
  const wasMyTurn = useRef(myTurn);
  useEffect(() => {
    const before = wasMyTurn.current;
    wasMyTurn.current = myTurn;
    if (!captain || !live || !myTurn || before || mode === "off") return;
    const c = audio();
    // After their own pop (a team picking twice in a row, like at a snake turn)
    if (c?.state === "running") setTimeout(chime, 350);
  }, [captain, myTurn, live, mode]);

  return { mode, choose, locked };
}

/** The sound button (top of the board): a bell, with a small menu on captain links */
export function SoundButton({
  captain,
  mode,
  choose,
  locked,
  up = false,
}: {
  captain: boolean;
  mode: Mode;
  choose: (m: Mode) => void;
  locked: boolean;
  /** At the bottom of the screen: the menu opens upward */
  up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const on = mode !== "off";
  const label = !on ? "Sound off" : captain ? (mode === "mine" ? "Sound: my picks" : "Sound: all picks") : "Sound on";
  const options: [Mode, string, string][] = [
    ["off", "Off", "No sounds"],
    ["mine", "My picks", "A chime when it's your turn and a pop when your pick goes in"],
    ["all", "All picks", "Plus a fanfare for everyone else's picks"],
  ];
  return (
    <div ref={ref} className="relative flex items-center gap-2">
      {locked && on && (
        <span className="hidden rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 sm:inline dark:bg-amber-900/40 dark:text-amber-200">
          Tap anywhere to turn on sound
        </span>
      )}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup={captain ? "menu" : undefined}
        aria-expanded={captain ? open : undefined}
        onClick={() => (captain ? setOpen((o) => !o) : choose(on ? "off" : "all"))}
        className={`flex h-9 w-9 items-center justify-center rounded-full border ${
          on ? "border-emerald-600 text-emerald-700 dark:text-emerald-400" : "border-neutral-300 text-neutral-400 dark:border-neutral-700"
        } ${locked && on ? "animate-pulse" : ""}`}
      >
        <Bell off={!on} />
      </button>
      {open && captain && (
        <div
          role="menu"
          className={`absolute right-0 z-40 w-64 ${up ? "bottom-full mb-1" : "top-full mt-1"} overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 text-left shadow-lg dark:border-neutral-800 dark:bg-neutral-900`}
        >
          {options.map(([m, title, hint]) => (
            <button
              key={m}
              type="button"
              role="menuitemradio"
              aria-checked={mode === m}
              onClick={() => {
                choose(m);
                setOpen(false);
              }}
              className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <span className="w-4 text-emerald-600">{mode === m ? "✓" : ""}</span>
              <span>
                <span className="block font-medium">{title}</span>
                <span className="block text-xs text-neutral-500">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A hollow outline bell (crossed out when off), drawn like the trophy */
function Bell({ off }: { off: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-[18px] w-[18px]"
    >
      {off ? (
        <>
          <path d="M9.346 5.353c.21 -.129 .428 -.246 .654 -.353a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3m-1 3h-13a4 4 0 0 0 2 -3v-3a6.996 6.996 0 0 1 1.273 -3.707" />
          <path d="M9 17v1a3 3 0 0 0 6 0v-1" />
          <path d="M3 3l18 18" />
        </>
      ) : (
        <>
          <path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6" />
          <path d="M9 17v1a3 3 0 0 0 6 0v-1" />
        </>
      )}
    </svg>
  );
}
