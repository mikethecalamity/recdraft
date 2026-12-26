"use client";

import { Icon } from "@/components/icon";
import { PickerSheet } from "@/components/picker-sheet";
import { ChipGroup } from "@/components/chip-group";

import { useState } from "react";
import { inputClass } from "@/components/autosave";
import type { Position } from "@/lib/types";
import { removePackageDeal, savePackageDeal } from "../../captain-actions";
import { clearRoster, setRosterPlayer, setSeasonLink } from "../../roster-actions";

export interface CaptainDeal {
  teamId: string;
  captainId: string;
  playerId: string;
  /** Null until picked on the Captains page */
  round: number | null;
}

/** Package deals shown under each player (and editable with the 🔗 button) */
export interface RosterDeals {
  /** Between regular players, both directions */
  links: Record<string, string[]>;
  /** With a captain (they need a round). Imported seasons don't have these: any pair was allowed. */
  captainDeals: CaptainDeal[];
  /** Each captain's team and the round the captain fills themselves (if they play) */
  captains: { teamId: string; captainId: string; round: number | null }[];
  rounds: number;
  editable: boolean;
}

export interface RosterPlayer {
  id: string;
  name: string;
  /** Position this season if checked in, otherwise their most recent one */
  positionId: string | null;
  included: boolean;
  /** Captain (on own team) or package-deal partner: can't be unchecked here */
  lockedReason?: string;
  /** Player page, when they're missing contact info the league needs and can't be checked in */
  needsContact?: string;
  /** "Needs a phone number", "Needs an email"… */
  needsWhat?: string;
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
  deals: initialDeals,
  fill,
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
  deals: RosterDeals;
  /** Fill from a previous season: only offered while nobody (besides captains and package deals) is checked in */
  fill?: React.ReactNode;
}) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [links, setLinks] = useState(initialDeals.links);
  const [captainDeals, setCaptainDeals] = useState(initialDeals.captainDeals);
  const [linking, setLinking] = useState<string | null>(null);
  /** Picked a captain in the list: waiting for the round */
  const [pendingCaptain, setPendingCaptain] = useState<{ rowId: string; partnerId: string } | null>(null);
  const editable = initialDeals.editable;
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name ?? "Someone";
  const captainOf = new Map(initialDeals.captains.map((c) => [c.captainId, c]));
  const inCaptainDeal = (id: string) => captainDeals.some((d) => d.playerId === id);
  const hasDeal = (id: string) => !!links[id]?.length || captainDeals.some((d) => d.playerId === id || d.captainId === id);

  function showError(id: string, error: string) {
    setErrors((e) => ({ ...e, [id]: error }));
  }
  function clearError(id: string) {
    setErrors((e) => {
      const n = { ...e };
      delete n[id];
      return n;
    });
  }

  async function link(id: string, partnerId: string, on: boolean) {
    const before = links;
    const edit = (l: Record<string, string[]>, a: string, b: string) => ({
      ...l,
      [a]: on ? [...(l[a] ?? []), b] : (l[a] ?? []).filter((x) => x !== b),
    });
    setLinks((l) => edit(edit(l, id, partnerId), partnerId, id));
    if (on) setLinking(null);
    clearError(id);
    const result = await setSeasonLink(leagueSlug, seasonSlug, id, partnerId, on);
    if (result.error) {
      setLinks(before);
      showError(id, result.error);
    }
  }

  /** Rounds a captain's team still has free for a package deal */
  function freeRounds(captainId: string): number[] {
    const c = captainOf.get(captainId);
    const used = new Set([
      ...(c?.round != null ? [c.round] : []),
      ...captainDeals.filter((d) => d.captainId === captainId && d.round != null).map((d) => d.round!),
    ]);
    return Array.from({ length: initialDeals.rounds }, (_, i) => i + 1).filter((r) => !used.has(r));
  }

  async function addCaptainDeal(rowId: string, captainId: string, playerId: string, round: number) {
    const c = captainOf.get(captainId)!;
    const deal = { teamId: c.teamId, captainId, playerId, round };
    setCaptainDeals((ds) => [...ds, deal]);
    setPendingCaptain(null);
    setLinking(null);
    clearError(rowId);
    const result = await savePackageDeal(leagueSlug, seasonSlug, { teamId: c.teamId, playerId, round });
    if (result.error) {
      setCaptainDeals((ds) => ds.filter((d) => d !== deal));
      showError(rowId, result.error);
    }
  }

  async function removeCaptainDeal(rowId: string, deal: CaptainDeal) {
    setCaptainDeals((ds) => ds.filter((d) => d !== deal));
    clearError(rowId);
    const result = await removePackageDeal(leagueSlug, seasonSlug, deal.teamId, deal.playerId);
    if (result.error) {
      setCaptainDeals((ds) => [...ds, deal]);
      showError(rowId, result.error);
    }
  }

  /** Who a player can be paired with from the list */
  function partnerChoices(r: RosterPlayer): RosterPlayer[] {
    const mine = new Set([...(links[r.id] ?? []), ...captainDeals.filter((d) => d.captainId === r.id).map((d) => d.playerId)]);
    const isCaptain = captainOf.has(r.id);
    return rows.filter((o) => {
      if (!o.included || o.id === r.id || mine.has(o.id) || inCaptainDeal(o.id)) return false;
      const otherCaptain = captainOf.has(o.id);
      // Captains pair with regular players who aren't in other deals; regular players with anyone else
      // (anyone paired with them comes along as the captain's package deals too)
      if (isCaptain) return !otherCaptain;
      if (otherCaptain) return freeRounds(o.id).length > 0;
      return true;
    });
  }

  function choosePartner(r: RosterPlayer, partnerId: string) {
    if (captainOf.has(r.id) || captainOf.has(partnerId)) setPendingCaptain({ rowId: r.id, partnerId });
    else link(r.id, partnerId, true);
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

  // Checked in and free to uncheck (captains who play and package deals stay)
  const removable = rows.filter((r) => r.included && !r.lockedReason && !hasDeal(r.id));
  const [clearing, setClearing] = useState(false);
  async function removeAll() {
    if (!confirm(`Uncheck all ${removable.length} players? Captains and package-deal partners stay checked in.`)) return;
    setClearing(true);
    const r = await clearRoster(leagueSlug, seasonSlug);
    setClearing(false);
    if (r.error) alert(r.error);
    else setRows((rs) => rs.map((x) => (removable.some((y) => y.id === x.id) ? { ...x, included: false } : x)));
  }

  const q = query.trim().toLowerCase();
  const visible = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;

  return (
    <div className="space-y-4">
      {!locked && removable.length === 0 && fill}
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

      {locked && !editable && <p className="text-sm text-amber-700 dark:text-amber-400">The draft has started, so the roster is locked.</p>}
      {locked && editable && (
        <p className="text-sm text-neutral-500">
          This season was imported, so the roster is locked. Tap <Icon name="link" /> next to a player to add a package deal.
        </p>
      )}

      {!locked && removable.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={clearing}
            onClick={removeAll}
            className="text-sm font-medium text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
          >
            {clearing ? "Removing…" : `Remove all ${removable.length}`}
          </button>
        </div>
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
                    disabled={
                      locked || ((!!r.lockedReason || hasDeal(r.id)) && r.included) || (!!r.needsContact && !r.included) || saving.has(r.id)
                    }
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
                  {(r.lockedReason || (!locked && r.included && hasDeal(r.id))) && (
                    <span className="shrink-0 text-xs text-neutral-500">{r.lockedReason ?? "Package deal"}</span>
                  )}
                </label>
                {editable && r.included && !inCaptainDeal(r.id) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLinking(linking === r.id ? null : r.id);
                      setPendingCaptain(null);
                    }}
                    aria-label={`Add a package deal for ${r.name}`}
                    aria-expanded={linking === r.id}
                    title="Add a package deal"
                    className={`shrink-0 rounded-md px-1.5 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                      linking === r.id || links[r.id]?.length ? "" : "opacity-40 grayscale"
                    }`}
                  >
                    <Icon name="link" label="Package deal" />
                  </button>
                )}
                {r.needsContact && !r.included && (
                  <a href={r.needsContact} className="shrink-0 text-xs text-amber-700 hover:underline dark:text-amber-400">
                    {r.needsWhat ?? "Needs a phone number"}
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
              {r.included && (hasDeal(r.id) || linking === r.id) ? (
                <div className="mt-1 space-y-1 pl-8">
                  {(links[r.id] ?? []).map((pid) => (
                    <DealLine
                      key={pid}
                      text={`Package deal with ${nameOf(pid)}`}
                      onRemove={editable ? () => link(r.id, pid, false) : undefined}
                    />
                  ))}
                  {captainDeals
                    .filter((d) => d.captainId === r.id || d.playerId === r.id)
                    .sort((a, b) => (a.round ?? 99) - (b.round ?? 99))
                    .map((d) => (
                      <DealLine
                        key={`${d.captainId}:${d.playerId}`}
                        text={
                          d.captainId === r.id
                            ? `Package deal with ${nameOf(d.playerId)}`
                            : `Package deal with captain ${nameOf(d.captainId)}`
                        }
                        onRemove={editable ? () => removeCaptainDeal(r.id, d) : undefined}
                      />
                    ))}
                  {linking === r.id &&
                    (pendingCaptain?.rowId === r.id ? (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span>
                          {captainOf.has(r.id) ? nameOf(pendingCaptain.partnerId) : `Captain ${nameOf(pendingCaptain.partnerId)}`}: pick a
                          round
                        </span>
                        <ChipGroup
                          label="Round"
                          value={null}
                          onChange={(round) => {
                            if (!round) return;
                            const captainId = captainOf.has(r.id) ? r.id : pendingCaptain.partnerId;
                            const playerId = captainOf.has(r.id) ? pendingCaptain.partnerId : r.id;
                            addCaptainDeal(r.id, captainId, playerId, round);
                          }}
                          options={(() => {
                            const free = new Set(freeRounds(captainOf.has(r.id) ? r.id : pendingCaptain.partnerId));
                            return Array.from({ length: initialDeals.rounds }, (_, i) => i + 1).map((n) => ({
                              value: n,
                              label: String(n),
                              disabled: !free.has(n),
                              title: free.has(n) ? `Round ${n}` : "This captain already uses this round",
                            }));
                          })()}
                        />
                        <button type="button" onClick={() => setPendingCaptain(null)} className="text-xs text-neutral-500 hover:underline">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <PickerSheet
                        value=""
                        defaultOpen
                        title={`Package deal with ${r.name.split(" ")[0]}`}
                        placeholder="Package deal with…"
                        ariaLabel={`Package deal partner for ${r.name}`}
                        onChange={(id) => choosePartner(r, id)}
                        onClose={() => setLinking(null)}
                        options={partnerChoices(r).map((o) => ({
                          id: o.id,
                          name: o.name,
                          hint: captainOf.has(o.id) ? "captain" : links[o.id]?.length ? "🔗" : undefined,
                        }))}
                        className="w-full py-1 text-sm sm:w-auto"
                      />
                    ))}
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

function DealLine({ text, onRemove }: { text: string; onRemove?: () => void }) {
  return (
    <div className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
      <span aria-hidden>
        <Icon name="link" />
      </span>
      <span className="truncate">{text}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove: ${text}`}
          title="Remove"
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-xs leading-none text-neutral-500 hover:border-red-400 hover:text-red-600 dark:border-neutral-700"
        >
          −
        </button>
      )}
    </div>
  );
}
