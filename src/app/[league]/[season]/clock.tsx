"use client";

import { Icon } from "@/components/icon";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { BoardData } from "@/lib/board-data";
import { formatClock, PICK_SECONDS, pickSecondsLabel, TIMER_OFF } from "@/lib/clock";
import { pauseClock, pausePicks, setPickSeconds, startClock } from "./actions";

/** Time left on the current pick, ticking. null = the timer hasn't been started. */
function useRemaining(clock: BoardData["clock"]): number | null {
  const offset = useRef(0); // server time − this device's time
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    offset.current = clock.serverNow - Date.now();
  }, [clock.serverNow]);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset.current);
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, []);
  if (clock.pausedMs != null) return clock.pausedMs;
  if (!clock.deadline) return null;
  return Math.max(0, Date.parse(clock.deadline) - (now ?? clock.serverNow));
}

/**
 * Top-middle pick timer. Admins start it, pause it and change its length;
 * everyone else just sees it count down. At 10 seconds a red glow flashes
 * around the screen until the pick is in (nothing happens at 0 for now).
 */
export function DraftClock({ data }: { data: BoardData }) {
  const { clock, season, viewer } = data;
  const remaining = useRemaining(clock);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // What's being done, shown on the button right away ("Pausing…"), so a slow moment doesn't invite a second tap
  const [doing, setDoing] = useState<string | null>(null);
  const router = useRouter();
  const run = (label: string, fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      setDoing(label);
      try {
        const r = await fn();
        if (r.error) setError(r.error);
        else router.refresh();
      } catch {
        setError("Couldn't reach RecDraft. Nothing was changed. Check your connection and try again.");
      } finally {
        setDoing(null);
      }
    });
  const busy = pending && doing;
  if (season.status !== "drafting") return null;
  // No pick timer: admins can still pause picks (captains wait), everyone sees when it's paused
  if (clock.pickSeconds === TIMER_OFF) {
    if (!viewer.isAdmin) {
      return clock.held ? (
        <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          <Icon name="pause" /> Paused
        </span>
      ) : null;
    }
    return (
      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(clock.held ? "Resuming…" : "Pausing…", () => pausePicks(data.league.slug, season.slug, !clock.held))}
          className={`rounded-xl px-4 py-2 text-sm font-bold shadow disabled:opacity-50 ${
            clock.held
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          }`}
        >
          {busy ||
            (clock.held ? (
              <>
                <Icon name="play" /> Resume picks
              </>
            ) : (
              <>
                <Icon name="pause" /> Pause picks
              </>
            ))}
        </button>
        {clock.held && <span className="text-xs text-neutral-500">Captains can&apos;t pick until you resume</span>}
        {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      </div>
    );
  }
  const l = data.league.slug;
  const s = season.slug;

  if (remaining == null) {
    if (!viewer.isAdmin) return null;
    return (
      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          disabled={pending}
          onClick={() => run("Starting…", () => startClock(l, s))}
          className="rounded-xl bg-emerald-600 px-5 py-2.5 text-base font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy || (
            <>
              <Icon name="play" /> Start
            </>
          )}
        </button>
        <span className="text-xs text-neutral-500">Starts the {pickSecondsLabel(clock.pickSeconds)} pick timer</span>
        {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      </div>
    );
  }

  // Stopped at 0:00 (after undoing the final pick): no glow, admin starts it again
  const stopped = clock.pausedMs === 0;
  const paused = clock.pausedMs != null && !stopped;
  const urgent = remaining <= 10_000;
  // Glow only for the captain on the clock and anyone just watching (not admins or other captains)
  const onClockTeam = data.board?.onClock?.teamId;
  const otherCaptain = viewer.captainOf.length > 0 && !viewer.captainOf.includes(onClockTeam ?? "");
  const glow = urgent && clock.pausedMs == null && !viewer.isAdmin && !otherCaptain;

  return (
    <div className="flex flex-col items-center gap-1">
      {glow && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 animate-pulse shadow-[inset_0_0_90px_28px_rgba(220,38,38,0.6)]"
        />
      )}
      <div
        role="timer"
        aria-label="Time left for this pick"
        className={`font-mono text-4xl font-extrabold tabular-nums tracking-tight sm:text-5xl ${
          paused || stopped ? "text-neutral-400" : urgent ? "text-red-600 dark:text-red-500" : ""
        }`}
      >
        {formatClock(remaining)}
      </div>
      {paused && <span className="text-xs font-semibold text-neutral-500">Paused</span>}
      {viewer.isAdmin && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(stopped ? "Starting…" : paused ? "Resuming…" : "Pausing…", () => (stopped ? startClock(l, s) : pauseClock(l, s, !paused)))
            }
            className="rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {busy ||
              (stopped ? (
                <>
                  <Icon name="play" /> Start
                </>
              ) : paused ? (
                <>
                  <Icon name="play" /> Resume
                </>
              ) : (
                <>
                  <Icon name="pause" /> Pause
                </>
              ))}
          </button>
          <select
            aria-label="Pick timer"
            value={clock.pickSeconds}
            disabled={pending}
            onChange={(e) => run("Saving…", () => setPickSeconds(l, s, Number(e.target.value)))}
            className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            {PICK_SECONDS.map((sec) => (
              <option key={sec} value={sec}>
                {pickSecondsLabel(sec)}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
