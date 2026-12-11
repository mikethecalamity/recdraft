"use client";

import { useState } from "react";
import { inputClass } from "@/components/autosave";
import type { Position } from "@/lib/types";
import { setRosterPlayer, setSeasonLink } from "../../actions";

export interface RosterPlayer {
  id: string;
  name: string;
  /** Position this season if checked in, otherwise their most recent one */
  positionId: string | null;
  included: boolean;
  /** Captain (on own team) or package-deal partner: can't be unchecked here */
  lockedReason?: string;
  /** Player page, when they're missing a phone or email and can't be checked in */
  needsContact?: string;
  /** Marked inactive (only listed because they're already checked in) */
  inactive?: boolean;
}

/** Check players in and out of a season; each change saves immediately. */
export function RosterEditor({
  leagueSlug,
  seasonSlug,
  initial,
  positions,
  positionsEnabled,
  limits,
  teamCount,
  required,
  exact,
  coachIds,
  locked,
  links: initialLinks,
  linksLocked,
}: {
  leagueSlug: string;
  seasonSlug: string;
  initial: RosterPlayer[];
  positions: Position[];
  positionsEnabled: boolean;
  limits: Record<string, number>;
  teamCount: number;
  required: number;
  exact: boolean;
  /** Captains who only coach (not on a team) don't count toward the roster */
  coachIds: string[];
  locked: boolean;
  /** Imported seasons: package-deal partners by player, editable with the 🔗 button */
  links?: Record<string, string[]>;
  linksLocked?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<Record<string, string[]>>(initialLinks ?? {});
  const [linking, setLinking] = useState<string | null>(null);
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name ?? "Someone";

  async function link(id: string, partnerId: string, on: boolean) {
    const before = links;
    const edit = (l: Record<string, string[]>, a: string, b: string) => ({
      ...l,
      [a]: on ? [...(l[a] ?? []), b] : (l[a] ?? []).filter((x) => x !== b),
    });
    setLinks((l) => edit(edit(l, id, partnerId), partnerId, id));
    if (on) setLinking(null);
    const result = await setSeasonLink(leagueSlug, seasonSlug, id, partnerId, on);
    if (result.error) {
      setLinks(before);
      setErrors((e) => ({ ...e, [id]: result.error! }));
    }
  }

  async function change(id: string, patch: Partial<RosterPlayer>) {
    const before = rows.find((r) => r.id === id)!;
    const next = { ...before, ...patch };
    setRows((rs) => rs.map((r) => (r.id === id ? next : r)));
    setSaving((s) => new Set(s).add(id));
    const result = await setRosterPlayer(leagueSlug, seasonSlug, id, next.included, positionsEnabled ? next.positionId : before.positionId);
    setSaving((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
    if (result.error) {
      setRows((rs) => rs.map((r) => (r.id === id ? before : r)));
      setErrors((e) => ({ ...e, [id]: result.error! }));
    } else {
      setErrors((e) => {
        const n = { ...e };
        delete n[id];
        return n;
      });
    }
  }

  const counted = rows.filter((r) => r.included && !coachIds.includes(r.id));
  const totalOk = exact ? counted.length === required : counted.length >= required;

  // Per-position check for counted positions: exactly teams × count (at least, if some positions are "any number")
  const allCounted = positions.length > 0 && positions.every((p) => (limits[p.id] ?? 0) > 0);
  const byPosition = positionsEnabled
    ? positions.map((p) => {
        const have = counted.filter((r) => r.positionId === p.id).length;
        const need = (limits[p.id] ?? 0) * teamCount;
        const any = need === 0;
        return { p, have, need, any, ok: any || (exact && allCounted ? have === need : have >= need) };
      })
    : [];
  const missingPosition = positionsEnabled ? counted.filter((r) => !r.positionId).length : 0;
  const fixes = [
    ...byPosition
      .filter((x) => !x.ok)
      .map((x) =>
        x.have < x.need
          ? `add ${x.need - x.have} ${x.p.name}${x.need - x.have === 1 ? "" : "s"}`
          : `remove ${x.have - x.need} ${x.p.name}${x.have - x.need === 1 ? "" : "s"}`,
      ),
    ...(missingPosition ? [`set a position for ${missingPosition} player${missingPosition === 1 ? "" : "s"}`] : []),
  ];
  const countOk = totalOk && fixes.length === 0;

  const q = query.trim().toLowerCase();
  const visible = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 -mx-4 space-y-2 border-b border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/95 sm:mx-0 sm:rounded-xl sm:border">
        <p className={`text-sm font-medium ${countOk ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
          {countOk ? "✓ " : ""}
          {counted.length} of {exact ? "" : "at least "}
          {required} players checked in ({teamCount} teams)
        </p>
        {byPosition.length > 0 && (
          <div className="flex flex-wrap gap-3 text-xs">
            {byPosition.map(({ p, have, need, any, ok }) => (
              <span
                key={p.id}
                className={`flex items-center gap-1 ${ok ? "text-neutral-500" : "font-medium text-amber-700 dark:text-amber-400"}`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
                {any ? (
                  `${p.name} ${have} (any number)`
                ) : (
                  <>
                    {p.name} {have}/{exact && allCounted ? "" : "≥"}
                    {need}
                    {ok && " ✓"}
                  </>
                )}
              </span>
            ))}
          </div>
        )}
        {fixes.length > 0 && (
          <p className="text-xs text-amber-700 dark:text-amber-400">To fix: {fixes.join(" · ").replace(/^./, (c) => c.toUpperCase())}</p>
        )}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${rows.length} players`}
          aria-label="Search players"
          className={`${inputClass} w-full`}
        />
      </div>

      {locked && !initialLinks && (
        <p className="text-sm text-amber-700 dark:text-amber-400">The draft has started, so the roster is locked.</p>
      )}
      {initialLinks && !linksLocked && (
        <p className="text-sm text-neutral-500">
          This season was imported, so the roster is locked. Tap 🔗 next to a player to add a package deal.
        </p>
      )}

      <ul className="space-y-1">
        {visible.map((r) => {
          const color = positionsEnabled && r.included ? positions.find((p) => p.id === r.positionId)?.color : undefined;
          return (
            <li
              key={r.id}
              className="-mx-2 rounded-lg px-2 py-2"
              // Light tint of the player's position color once they're checked in with one
              style={color ? { backgroundColor: `${color}1f` } : undefined}
            >
              <div className="flex items-center gap-3">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={r.included}
                    disabled={locked || (!!r.lockedReason && r.included) || (!!r.needsContact && !r.included) || saving.has(r.id)}
                    onChange={(e) => change(r.id, { included: e.target.checked })}
                    className="h-5 w-5 shrink-0 accent-emerald-600"
                  />
                  <span className={`truncate ${r.included ? "" : "text-neutral-500"}`}>{r.name}</span>
                  {r.inactive && (
                    <span
                      className="shrink-0 rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                      title="Inactive: once unchecked they can't be checked back in"
                    >
                      Inactive
                    </span>
                  )}
                  {r.lockedReason && <span className="shrink-0 text-xs text-neutral-500">{r.lockedReason}</span>}
                </label>
                {initialLinks && r.included && !linksLocked && (
                  <button
                    type="button"
                    onClick={() => setLinking(linking === r.id ? null : r.id)}
                    aria-label={`Add a package deal for ${r.name}`}
                    aria-expanded={linking === r.id}
                    title="Add a package deal"
                    className={`shrink-0 rounded-md px-1.5 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                      linking === r.id || links[r.id]?.length ? "" : "opacity-40 grayscale"
                    }`}
                  >
                    🔗
                  </button>
                )}
                {r.needsContact && !r.included && (
                  <a href={r.needsContact} className="shrink-0 text-xs text-amber-700 hover:underline dark:text-amber-400">
                    Needs phone &amp; email
                  </a>
                )}
                {positionsEnabled && (
                  <select
                    value={r.positionId ?? ""}
                    disabled={locked || !r.included || saving.has(r.id)}
                    onChange={(e) => change(r.id, { positionId: e.target.value || null })}
                    aria-label={`${r.name}'s position`}
                    className={`${inputClass} py-1 text-sm disabled:opacity-40`}
                  >
                    {/* The blank choice only shows until a position is picked */}
                    {!r.positionId && <option value="">Position</option>}
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {(links[r.id]?.length || linking === r.id) && r.included ? (
                <div className="mt-1 space-y-1 pl-8">
                  {(links[r.id] ?? []).map((pid) => (
                    <div key={pid} className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
                      <span aria-hidden>🔗</span>
                      <span className="truncate">Package deal with {nameOf(pid)}</span>
                      {!linksLocked && (
                        <button
                          type="button"
                          onClick={() => link(r.id, pid, false)}
                          aria-label={`Remove package deal with ${nameOf(pid)}`}
                          title="Remove"
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-xs leading-none text-neutral-500 hover:border-red-400 hover:text-red-600 dark:border-neutral-700"
                        >
                          −
                        </button>
                      )}
                    </div>
                  ))}
                  {linking === r.id && (
                    <select
                      autoFocus
                      value=""
                      onChange={(e) => e.target.value && link(r.id, e.target.value, true)}
                      aria-label={`Package deal partner for ${r.name}`}
                      className={`${inputClass} w-full py-1 text-sm sm:w-auto`}
                    >
                      <option value="">Package deal with…</option>
                      {rows
                        .filter((o) => o.included && o.id !== r.id && !(links[r.id] ?? []).includes(o.id))
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              ) : null}
              {errors[r.id] && <p className="pl-8 text-xs text-red-600 dark:text-red-400">{errors[r.id]}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
