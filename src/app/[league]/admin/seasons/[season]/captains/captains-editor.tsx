"use client";

import { defaultTeamNames } from "@/lib/draft";
import { useState } from "react";
import { AddButton, inputClass, TrashButton } from "@/components/autosave";
import { deleteTeam, removePackageDeal, savePackageDeal, savePickRange, saveTeam, saveTeamColor } from "../../captain-actions";
import { TEAM_COLORS } from "@/lib/roster-sheet";
import { uid } from "@/lib/uid";
import { PickerSheet } from "@/components/picker-sheet";
import { ChipGroup } from "@/components/chip-group";
import { RangeSlider } from "@/components/range-slider";

export interface TeamDraft {
  key: string;
  id?: string;
  name: string;
  captainPlayerId: string;
  captainRound: number | null;
  /** Header color on the printed rosters */
  color?: string | null;
  /** Allowed picks in the draft order, e.g. 1–4 (null = no limit) */
  pickMin?: number | null;
  pickMax?: number | null;
  deals: { key: string; playerId: string; round: number | null; saved?: string }[];
}

type Option = { id: string; name: string };

/** Captains (one team each), their locked rounds, team names and package deals. */
export function CaptainsEditor({
  leagueSlug,
  seasonSlug,
  rounds,
  teamCount,
  captainOnTeam,
  setupOpen,
  drafting = false,
  readOnlyReason,
  initial,
  players,
  rosterIds,
  linkedIds,
  rosterHref,
}: {
  leagueSlug: string;
  seasonSlug: string;
  rounds: number;
  /** How many teams the season has: no more captains than this */
  teamCount: number;
  captainOnTeam: boolean;
  /** Before the draft starts; afterwards only team names can change */
  setupOpen: boolean;
  /** Mid-draft: say why captains can't change (not needed once the draft is done) */
  drafting?: boolean;
  /** Locked or archived: nothing can change */
  readOnlyReason?: string;
  initial: TeamDraft[];
  players: Option[];
  /** Players checked into this season */
  rosterIds: string[];
  /** In a package deal with another regular player (set on the Roster page) */
  linkedIds: string[];
  rosterHref: string;
}) {
  const [teams, setTeams] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);

  const setError = (key: string, msg?: string) =>
    setErrors((e) => {
      const n = { ...e };
      if (msg) n[key] = msg;
      else delete n[key];
      return n;
    });
  const patch = (key: string, p: Partial<TeamDraft> | ((t: TeamDraft) => Partial<TeamDraft>)) =>
    setTeams((ts) => ts.map((t) => (t.key === key ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)));
  const flash = (key: string) => {
    setSaved(key);
    setTimeout(() => setSaved((s) => (s === key ? null : s)), 1200);
  };

  async function persistTeam(team: TeamDraft) {
    if (!team.captainPlayerId) return;
    const result = await saveTeam(leagueSlug, seasonSlug, {
      teamId: team.id,
      captainPlayerId: team.captainPlayerId,
      captainRound: team.captainRound,
      name: team.name,
    });
    if (result.error) return setError(team.key, result.error);
    setError(team.key);
    patch(team.key, { id: result.teamId, name: result.name ?? team.name, ...(result.color ? { color: result.color } : {}) });
    flash(team.key);
  }

  async function persistColor(team: TeamDraft, color: string) {
    const before = team.color;
    patch(team.key, { color });
    if (!team.id) return;
    const result = await saveTeamColor(leagueSlug, seasonSlug, team.id, color);
    if (result.error) {
      patch(team.key, { color: before });
      return setError(team.key, result.error);
    }
    setError(team.key);
    flash(team.key);
  }

  async function persistPickRange(team: TeamDraft, min: number | null, max: number | null) {
    patch(team.key, { pickMin: min, pickMax: max });
    if (!team.id) return;
    const result = await savePickRange(leagueSlug, seasonSlug, team.id, min, max);
    if (result.error) {
      patch(team.key, { pickMin: team.pickMin ?? null, pickMax: team.pickMax ?? null });
      return setError(`${team.key}:picks`, result.error);
    }
    setError(`${team.key}:picks`);
    flash(team.key);
  }

  async function persistDeal(team: TeamDraft, dealKey: string, next: { playerId: string; round: number | null }) {
    const deal = team.deals.find((d) => d.key === dealKey)!;
    patch(team.key, (t) => ({ deals: t.deals.map((d) => (d.key === dealKey ? { ...d, ...next } : d)) }));
    if (!team.id || !next.playerId || !next.round) return;
    const result = await savePackageDeal(leagueSlug, seasonSlug, {
      teamId: team.id,
      playerId: next.playerId,
      round: next.round,
      previousPlayerId: deal.saved,
    });
    if (result.error) return setError(dealKey, result.error);
    setError(dealKey);
    patch(team.key, (t) => ({ deals: t.deals.map((d) => (d.key === dealKey ? { ...d, saved: next.playerId } : d)) }));
    flash(dealKey);
  }

  async function dropDeal(team: TeamDraft, dealKey: string) {
    const deal = team.deals.find((d) => d.key === dealKey)!;
    if (team.id && deal.saved) {
      const result = await removePackageDeal(leagueSlug, seasonSlug, team.id, deal.saved);
      if (result.error) return setError(dealKey, result.error);
    }
    patch(team.key, (t) => ({ deals: t.deals.filter((d) => d.key !== dealKey) }));
  }

  async function dropTeam(team: TeamDraft) {
    if (team.id) {
      if (!confirm(`Remove ${team.name || `Team ${name(team.captainPlayerId).split(" ")[0]}`} and its package deals?`)) return;
      const result = await deleteTeam(leagueSlug, seasonSlug, team.id);
      if (result.error) return setError(team.key, result.error);
    }
    setTeams((ts) => ts.filter((t) => t.key !== team.key));
  }

  // Someone can only be one team's captain or one package deal
  const taken = (except: string) =>
    new Set(teams.flatMap((t) => [t.captainPlayerId, ...t.deals.map((d) => d.playerId)]).filter((id) => id && id !== except));
  const roundsUsed = (t: TeamDraft, exceptDeal?: string) =>
    new Set([
      ...(captainOnTeam && t.captainRound ? [t.captainRound] : []),
      ...t.deals.filter((d) => d.key !== exceptDeal && d.round).map((d) => d.round!),
    ]);
  const roundOptions = Array.from({ length: rounds }, (_, i) => i + 1);
  const onRoster = new Set(rosterIds);
  // Playing captains and package-deal partners come from the roster; coaching captains can be anyone
  // Players paired with other players (🔗) bring them along as this captain's package deals
  const linked = new Set(linkedIds);
  const captainChoices = captainOnTeam ? players.filter((p) => onRoster.has(p.id)) : players;
  const dealChoices = players.filter((p) => onRoster.has(p.id));
  const options = (list: Option[], current: string) => list.filter((p) => p.id === current || !taken(current).has(p.id));
  const name = (id: string) => players.find((p) => p.id === id)?.name ?? "";
  // "Team Nate", or "Team NateM" / "Team NateG" when captains share a first name
  const defaults = defaultTeamNames(
    teams.map((t) => {
      const [first = "", ...rest] = name(t.captainPlayerId).split(" ");
      return { first, last: rest.join(" ") };
    }),
  );
  const defaultNameOf = (key: string) => defaults[teams.findIndex((t) => t.key === key)] ?? "Team";

  return (
    <div className="space-y-4">
      {setupOpen && dealChoices.length === 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/40">
          No one is checked into this season yet.{" "}
          <a href={rosterHref} className="font-medium underline">
            Set up the Roster
          </a>{" "}
          first: {captainOnTeam ? "captains and " : ""}package-deal partners are picked from it.
        </p>
      )}
      {readOnlyReason ? (
        <p className="text-sm text-amber-700 dark:text-amber-400">{readOnlyReason}</p>
      ) : (
        drafting && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            The draft has started: only team names can change. Reset the draft to change captains.
          </p>
        )
      )}
      {teams.map((team) => (
        <section key={team.key} className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="block space-y-1">
                <span className="block text-xs font-medium text-neutral-500">Captain</span>
                <PickerSheet
                  value={team.captainPlayerId}
                  disabled={!setupOpen}
                  defaultOpen={!team.id && !team.captainPlayerId}
                  title="Choose a captain"
                  placeholder="Choose a captain…"
                  ariaLabel="Captain"
                  onChange={(id) => {
                    const next = { ...team, captainPlayerId: id };
                    patch(team.key, next);
                    persistTeam(next);
                  }}
                  options={options(captainChoices, team.captainPlayerId)
                    .concat(
                      team.captainPlayerId && !captainChoices.some((p) => p.id === team.captainPlayerId)
                        ? players.filter((p) => p.id === team.captainPlayerId)
                        : [],
                    )
                    .map((p) => ({ id: p.id, name: p.name, hint: linked.has(p.id) ? "🔗" : undefined }))}
                  className="w-full"
                />
              </div>
              {captainOnTeam && (
                <div className="flex items-start gap-2">
                  <span className="shrink-0 pt-2.5 text-xs font-medium text-neutral-500">Round</span>
                  <ChipGroup
                    className="min-w-0 flex-1"
                    label="Captain's round"
                    value={team.captainRound}
                    disabled={!setupOpen || !team.captainPlayerId}
                    onChange={(round) => {
                      const next = { ...team, captainRound: round };
                      patch(team.key, next);
                      persistTeam(next);
                    }}
                    options={roundOptions.map((r) => ({
                      value: r,
                      label: String(r),
                      disabled: roundsUsed(team).has(r),
                      title: roundsUsed(team).has(r) ? "A package deal already uses this round" : `Round ${r}`,
                    }))}
                  />
                </div>
              )}
            </div>
            {setupOpen && (
              <div className="pt-5">
                <TrashButton label={`Remove ${team.name || "captain"}`} onClick={() => dropTeam(team)} />
              </div>
            )}
          </div>

          {team.id && (
            <PickRange team={team} teamCount={teamCount} editable={setupOpen} onSave={(min, max) => persistPickRange(team, min, max)} />
          )}

          {team.id && (
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-neutral-500">Team name</span>
              <div className="flex items-center gap-2">
                <TeamColor color={team.color ?? null} disabled={!!readOnlyReason} onChange={(c) => persistColor(team, c)} />
                <input
                  value={team.name}
                  disabled={!!readOnlyReason}
                  onChange={(e) => patch(team.key, { name: e.target.value })}
                  onBlur={() => persistTeam(teams.find((t) => t.key === team.key)!)}
                  placeholder={defaultNameOf(team.key)}
                  className={`${inputClass} min-w-0 flex-1`}
                />
              </div>
            </label>
          )}

          {team.id && (team.deals.length > 0 || setupOpen) && (
            <div className="space-y-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
              <p className="text-xs font-medium text-neutral-500">
                Package deals (players auto-linked to this captain, each in a set round)
              </p>
              {team.deals.map((d) => (
                <div key={d.key} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <PickerSheet
                      value={d.playerId}
                      disabled={!setupOpen}
                      defaultOpen={!d.playerId}
                      title="Package deal with…"
                      placeholder="Choose a player…"
                      ariaLabel="Package deal player"
                      onChange={(id) => persistDeal(team, d.key, { playerId: id, round: d.round })}
                      options={options(dealChoices, d.playerId)
                        .concat(
                          d.playerId && !dealChoices.some((p) => p.id === d.playerId) ? players.filter((p) => p.id === d.playerId) : [],
                        )
                        .map((p) => ({ id: p.id, name: p.name, hint: linked.has(p.id) ? "🔗" : undefined }))}
                      className="min-w-0 flex-1"
                    />
                    {setupOpen && <TrashButton label="Remove package deal" onClick={() => dropDeal(team, d.key)} />}
                  </div>
                  {d.playerId && (
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 pt-2.5 text-xs font-medium text-neutral-500">Round</span>
                      <ChipGroup
                        className="min-w-0 flex-1"
                        label="Package deal round"
                        value={d.round}
                        disabled={!setupOpen}
                        onChange={(round) => persistDeal(team, d.key, { playerId: d.playerId, round })}
                        options={roundOptions.map((r) => ({
                          value: r,
                          label: String(r),
                          disabled: roundsUsed(team, d.key).has(r),
                          title: roundsUsed(team, d.key).has(r) ? "This team already uses this round" : `Round ${r}`,
                        }))}
                      />
                    </div>
                  )}
                  {errors[d.key] && <p className="text-xs text-red-600 dark:text-red-400">{errors[d.key]}</p>}
                  {saved === d.key && <p className="text-xs text-emerald-600 dark:text-emerald-400">Saved</p>}
                </div>
              ))}
              {setupOpen && team.deals.every((d) => d.playerId) && (
                <AddButton onClick={() => patch(team.key, (t) => ({ deals: [...t.deals, { key: uid(), playerId: "", round: null }] }))}>
                  Add package deal
                </AddButton>
              )}
            </div>
          )}

          {errors[team.key] && <p className="text-sm text-red-600 dark:text-red-400">{errors[team.key]}</p>}
          {errors[`${team.key}:picks`] && <p className="text-sm text-red-600 dark:text-red-400">{errors[`${team.key}:picks`]}</p>}
          {saved === team.key && <p className="text-xs text-emerald-600 dark:text-emerald-400">Saved</p>}
        </section>
      ))}

      {setupOpen &&
        (teams.length < teamCount ? (
          <div className="flex items-center gap-3">
            <AddButton
              onClick={() => setTeams((ts) => [...ts, { key: uid(), name: "", captainPlayerId: "", captainRound: null, deals: [] }])}
            >
              Add captain
            </AddButton>
            <span className="text-sm text-neutral-500">
              {teams.length} of {teamCount} teams
            </span>
          </div>
        ) : (
          <p className="text-sm text-neutral-500">All {teamCount} teams have captains. To add more, raise Teams in Draft settings.</p>
        ))}
    </div>
  );
}

/** "+ Limit pick" until a range is set, then a "Picks 1–4" chip (tap to edit, × to clear). */
function PickRange({
  team,
  teamCount,
  editable,
  onSave,
}: {
  team: TeamDraft;
  teamCount: number;
  editable: boolean;
  onSave: (min: number | null, max: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  // While dragging, before the range is saved
  const [draft, setDraft] = useState<[number, number] | null>(null);
  // 1 to the last pick is no limit at all, so store it as cleared
  const save = (lo: number, hi: number) => (lo <= 1 && hi >= teamCount ? onSave(null, null) : onSave(lo, hi));
  const min = team.pickMin ?? null;
  const max = team.pickMax ?? null;
  const isSet = min !== null || max !== null;
  if (!isSet && !editable && !open) return null;
  const lo = min ?? 1;
  const hi = max ?? teamCount;
  const label = lo === hi ? `Pick #${lo} only` : `Picks ${lo}–${hi}`;
  const chip = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm";

  if (open && editable) {
    const [dLo, dHi] = draft ?? [lo, hi];
    return (
      <div className="space-y-1 rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
        <div className="flex items-center justify-between text-sm">
          <span className="text-neutral-600 dark:text-neutral-400">
            Allowed picks{" "}
            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
              {dLo <= 1 && dHi >= teamCount ? "Any" : dLo === dHi ? `#${dLo} only` : `${dLo}–${dHi}`}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setDraft(null);
              if (draft && (draft[0] !== lo || draft[1] !== hi)) save(draft[0], draft[1]);
            }}
            className="rounded-md px-2 py-1 font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
          >
            Done
          </button>
        </div>
        <RangeSlider label="Allowed picks" min={1} max={teamCount} value={[dLo, dHi]} onChange={setDraft} onCommit={() => {}} />
      </div>
    );
  }

  if (!isSet) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Limit where this team can land in the draft order"
        className={`${chip} border-neutral-300 text-neutral-500 hover:border-emerald-500 hover:text-emerald-700 dark:border-neutral-700 dark:hover:text-emerald-400`}
      >
        <span aria-hidden="true">+</span> Limit pick
      </button>
    );
  }

  return (
    <span
      className={`${chip} border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300`}
    >
      {editable ? (
        <button type="button" onClick={() => setOpen(true)} title="Change the pick range" className="font-medium">
          {label}
        </button>
      ) : (
        <span className="font-medium">{label}</span>
      )}
      {editable && (
        <button
          type="button"
          onClick={() => onSave(null, null)}
          aria-label="Clear the pick range"
          title="Clear"
          className="-mr-1 rounded-full px-1 leading-none hover:bg-emerald-100 dark:hover:bg-emerald-900"
        >
          ×
        </button>
      )}
    </span>
  );
}

/** The team's color swatch: tap for the palette (or any color). Only the printed rosters use it. */
function TeamColor({ color, disabled, onChange }: { color: string | null; disabled: boolean; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  const shown = color ?? "#E5E5E5";
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-label="Team color"
        title="Team color (on the printed rosters)"
        className="block h-9 w-9 rounded-lg border border-neutral-300 disabled:cursor-default dark:border-neutral-700"
        style={{ background: shown }}
      />
      {open && (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
          <span className="absolute left-0 top-full z-30 mt-1 block w-56 rounded-xl border border-neutral-200 bg-white p-2 shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
            <span className="mb-1.5 block text-xs text-neutral-500">Team color on the printed rosters</span>
            <span className="grid grid-cols-8 gap-1.5">
              {TEAM_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => {
                    setOpen(false);
                    if (c !== color) onChange(c);
                  }}
                  className={`h-6 w-6 rounded-md border ${c === color?.toUpperCase() ? "border-neutral-900 ring-2 ring-emerald-500 dark:border-white" : "border-black/10"}`}
                  style={{ background: c }}
                />
              ))}
            </span>
            <CustomColor
              color={color}
              onPick={(c) => {
                setOpen(false);
                if (c !== color?.toUpperCase()) onChange(c);
              }}
            />
          </span>
        </>
      )}
    </span>
  );
}

/** A color of their own: from the color wheel (the box with ×) or a hex code, then Use */
function CustomColor({ color, onPick }: { color: string | null; onPick: (color: string) => void }) {
  const custom = color && !TEAM_COLORS.includes(color.toUpperCase()) ? color.toUpperCase() : null;
  const [hex, setHex] = useState(custom ?? "");
  const [wheel, setWheel] = useState(custom ?? "#888888");
  const clean = (v: string) => {
    const h = v.trim().replace(/^#?/, "#").toUpperCase();
    return /^#[0-9A-F]{6}$/.test(h) ? h : /^#[0-9A-F]{3}$/.test(h) ? `#${[...h.slice(1)].map((c) => c + c).join("")}` : null;
  };
  const ok = clean(hex);
  return (
    <span className="mt-2 flex items-center gap-2 border-t border-neutral-200 pt-2 dark:border-neutral-800">
      <label
        title="Color wheel"
        className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-neutral-300 text-neutral-400 dark:border-neutral-700"
        style={ok || custom ? { background: ok ?? custom! } : undefined}
      >
        {!ok && !custom && <span aria-hidden="true">✕</span>}
        <input
          type="color"
          aria-label="Color wheel"
          value={wheel.toLowerCase()}
          onChange={(e) => {
            setWheel(e.target.value);
            setHex(e.target.value.toUpperCase());
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <input
        value={hex}
        onChange={(e) => setHex(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && ok && onPick(ok)}
        placeholder="#A1B2C3"
        aria-label="Hex code"
        maxLength={7}
        autoCapitalize="characters"
        spellCheck={false}
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2 py-1 font-mono text-sm dark:border-neutral-700 dark:bg-neutral-950"
      />
      <button
        type="button"
        disabled={!ok}
        onClick={() => ok && onPick(ok)}
        className="rounded-md px-2 py-1 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:text-neutral-400 disabled:hover:bg-transparent dark:text-emerald-400 dark:hover:bg-emerald-950/40"
      >
        Use
      </button>
    </span>
  );
}
