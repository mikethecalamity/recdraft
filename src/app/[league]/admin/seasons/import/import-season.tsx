"use client";

import { WithIcons } from "@/components/trophy";
import { SponsorModeCards } from "../../season-sponsors";
import type { SponsorsMode } from "@/lib/types";
import { useEffect, useRef, useState, useTransition } from "react";
import { MonthYear } from "@/components/month-year";
import { BoardEditor, type EditorPlayer } from "@/components/board-editor";
import { NameSlug } from "@/components/name-slug";
import type { Placement } from "@/lib/board-edit";
import { ReloadNotice } from "@/components/reload-notice";
import { RELOADING } from "@/components/update-watcher";
import { isRedirect, saveDraft, takeDraft } from "@/lib/saved-draft";
import { importSeason, previewSeasonImport, type SeasonImportPreview } from "./actions";

interface SavedImport {
  csv: string;
  source: string;
  pasted: string;
  sameAs: Record<string, string>;
  step: "details" | "board";
  details: [string, string][] | null;
  placement: Placement | null;
}

const card = "space-y-4 rounded-xl border border-neutral-200 p-4 sm:p-6 dark:border-neutral-800";
const button =
  "rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";

/** Import a past season's draft: file or paste → preview and questions → settings → import. */
export function ImportSeason({ leagueSlug, baseUrl, currentYear }: { leagueSlug: string; baseUrl: string; currentYear: number }) {
  const [sponsorsMode, setSponsorsMode] = useState<SponsorsMode>("league");
  const [csv, setCsv] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<SeasonImportPreview | null>(null);
  const [sameAs, setSameAs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [reading, startReading] = useTransition();
  const [saving, startSaving] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  // Step 3: review (and fix) the board before importing
  const [step, setStep] = useState<"details" | "board">("details");
  const [details, setDetails] = useState<FormData | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [stale, setStale] = useState(false);
  const draftKey = `import-season:${leagueSlug}`;

  /** A server call failed (usually RecDraft was updated while the page was open): keep everything for after a reload. */
  function keepForReload(text = csv, name = source) {
    saveForReload(text, name);
    setStale(true);
  }

  function saveForReload(text = csv, name = source) {
    if (text) {
      saveDraft(draftKey, {
        csv: text,
        source: name,
        pasted,
        sameAs,
        step,
        details: details ? ([...details.entries()].filter(([, v]) => typeof v === "string") as [string, string][]) : null,
        placement,
      } satisfies SavedImport);
    }
  }

  // "RecDraft was updated, Reload": save first so the import comes back
  const saveLatest = useRef(saveForReload);
  useEffect(() => {
    saveLatest.current = saveForReload;
  });
  useEffect(() => {
    const save = () => saveLatest.current();
    window.addEventListener(RELOADING, save);
    return () => window.removeEventListener(RELOADING, save);
  }, []);

  function load(text: string, name: string, restore?: SavedImport) {
    setError(null);
    setSameAs(restore?.sameAs ?? {});
    setPlacement(restore?.placement ?? null);
    setStep("details");
    setCsv(text);
    setSource(name);
    startReading(async () => {
      try {
        setPreview(await previewSeasonImport(leagueSlug, text));
        if (restore?.step === "board" && restore.details && restore.placement) {
          const data = new FormData();
          for (const [k, v] of restore.details) data.append(k, v);
          setDetails(data);
          setStep("board");
        }
      } catch {
        keepForReload(text, name);
      }
    });
  }

  // Back after a reload: pick up the saved import (sessionStorage only exists in the browser)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const saved = takeDraft<SavedImport>(draftKey);
    if (!saved) return;
    setPasted(saved.pasted);
    setPasting(!!saved.pasted);
    load(saved.csv, saved.source, saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const unanswered = preview?.questions.filter((q) => !(q.name in sameAs)).length ?? 0;
  const s = preview?.settings;
  const initialPlacement = (): Placement =>
    Object.fromEntries((preview?.rows ?? []).map((r) => [r.player, { team: r.team, round: r.round }]));

  function importNow() {
    if (!csv || !details) return;
    startSaving(async () => {
      setError(null);
      try {
        const r = await importSeason(leagueSlug, csv, sameAs, details, placement ?? undefined);
        if (r?.error) setError(r.error);
      } catch (e) {
        // A redirect after a successful import isn't a failure
        if (isRedirect(e)) throw e;
        keepForReload();
      }
    });
  }

  return (
    <div className="space-y-6">
      {stale && <ReloadNotice />}
      <section className={`${card} ${step === "board" ? "hidden" : ""}`}>
        <p className="text-sm text-neutral-500">
          One row per pick: <span className="font-mono">Pick, Team, Player, Position, Captain, Package deal</span>. Mark captains with
          &ldquo;Captain&rdquo;, and put a package-deal partner&apos;s name in the last column (more than one: separate them with
          &ldquo;;&rdquo;).
        </p>
        <div className="flex flex-wrap gap-2">
          <label className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            Choose file
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) load(await f.text(), f.name);
              }}
            />
          </label>
          <button type="button" onClick={() => setPasting((p) => !p)} aria-expanded={pasting} className={button}>
            Paste
          </button>
          <a
            href={`/${leagueSlug}/admin/seasons/import/example`}
            className="rounded-lg px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
          >
            Download example CSV
          </a>
        </div>
        {pasting && (
          <div className="space-y-2">
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={8}
              spellCheck={false}
              aria-label="Paste the draft"
              placeholder={
                "Pick,Team,Player,Position,Captain,Package deal\n1,Fuzzy Dice,Brianna Rivers,Setter,,\n5,Comets,Casey Brooks,Setter,Captain,"
              }
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-sm dark:border-neutral-700 dark:bg-neutral-900"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!pasted.trim() || reading}
                onClick={() => load(pasted, "Pasted text")}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Preview import
              </button>
            </div>
          </div>
        )}
        {reading && <p className="text-sm text-neutral-500">Reading…</p>}
      </section>

      {preview && !reading && (
        <div className={step === "board" ? "hidden" : "space-y-6"}>
          <section className={card}>
            <h2 className="text-lg font-semibold">{source}</h2>
            {preview.errors.length > 0 ? (
              <div className="space-y-1 text-sm">
                <p className="font-medium text-red-600 dark:text-red-400">Fix these in the file, then choose it again:</p>
                <ul className="list-disc space-y-0.5 pl-5 text-red-600 dark:text-red-400">
                  {preview.errors.slice(0, 25).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                  {preview.errors.length > 25 && <li>…and {preview.errors.length - 25} more</li>}
                </ul>
              </div>
            ) : (
              s && (
                <div className="space-y-4 text-sm">
                  <div>
                    <p className="font-medium">Worked out from the file</p>
                    <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-neutral-600 sm:grid-cols-2 dark:text-neutral-300">
                      <li>
                        {s.teamCount} teams × {s.rounds} rounds ({preview.picks} picks)
                      </li>
                      <li>
                        {s.format === "snake" ? "Snake" : "Linear"}
                        {s.reverseFinalRound ? ", last round reversed" : ""}
                      </li>
                      <li>Captains play on their own team</li>
                      <li>
                        {s.positionsEnabled
                          ? Object.entries(s.positionCounts)
                              .map(([p, n]) => `${n} ${p}`)
                              .join(", ") + " per team"
                          : "No positions"}
                      </li>
                      <li>Draft order from round 1 (below)</li>
                      {preview.packageDeals.length > 0 && <li>{preview.packageDeals.length} package deal(s)</li>}
                    </ul>
                  </div>
                  <div>
                    <p className="font-medium">Teams in draft order</p>
                    <ol className="mt-1 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
                      {preview.teams.map((t, i) => (
                        <li key={t.name} className="flex gap-2">
                          <span className="w-5 text-right font-mono text-neutral-500">{i + 1}.</span>
                          <span className="min-w-0">
                            {t.name}{" "}
                            <span className="text-neutral-500">
                              · <span className="text-amber-500">★</span> {t.captain}, round {t.captainRound}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <p className="font-medium">Players</p>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      {preview.linked} matched to existing players · {preview.added.length} new (added to your player list, name only)
                    </p>
                    {preview.added.length > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-neutral-500">Show new players</summary>
                        <p className="mt-1 text-neutral-500">{preview.added.join(", ")}</p>
                      </details>
                    )}
                  </div>
                  {preview.packageDeals.length > 0 && (
                    <div>
                      <p className="font-medium">Package deals</p>
                      <p className="text-neutral-600 dark:text-neutral-300">
                        <WithIcons text={preview.packageDeals.map(([a, b]) => `${a} 🔗 ${b}`).join(" · ")} />
                      </p>
                    </div>
                  )}
                  {preview.warnings.map((w) => (
                    <p key={w} className="text-amber-600 dark:text-amber-400">
                      {w}
                    </p>
                  ))}
                </div>
              )
            )}
          </section>

          {preview.errors.length === 0 && preview.questions.length > 0 && (
            <section className={`${card} bg-amber-50/50 dark:bg-amber-950/20`}>
              <h2 className="text-lg font-semibold">Are these new people?</h2>
              <p className="text-sm text-neutral-500">If it&apos;s the same person, the draft board shows the name you have on file.</p>
              {preview.questions.map((q) => (
                <fieldset key={q.name} className="space-y-1 text-sm">
                  <legend>
                    <span className="font-semibold">{q.name}</span>. You already have {q.matches.map((m) => m.name).join(" and ")}.
                  </legend>
                  {q.matches.map((m) => (
                    <label key={m.slug} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`q-${q.name}`}
                        checked={sameAs[q.name] === m.slug}
                        onChange={() => setSameAs((a) => ({ ...a, [q.name]: m.slug }))}
                        className="accent-emerald-600"
                      />
                      Same person as {m.name} <span className="text-neutral-500">({m.reason})</span>
                    </label>
                  ))}
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`q-${q.name}`}
                      checked={sameAs[q.name] === ""}
                      onChange={() => setSameAs((a) => ({ ...a, [q.name]: "" }))}
                      className="accent-emerald-600"
                    />
                    New player
                  </label>
                </fieldset>
              ))}
            </section>
          )}

          {preview.errors.length === 0 && s && (
            <form
              ref={form}
              className={card}
              onSubmit={(e) => {
                e.preventDefault();
                if (!csv || !form.current) return;
                const data = new FormData(form.current);
                if (!String(data.get("name") ?? "").trim()) return setError("Give the season a name.");
                if (!data.get("starts_month") || !data.get("starts_year") || !data.get("ends_month") || !data.get("ends_year")) {
                  return setError("Pick the month and year the season started and ended.");
                }
                setError(null);
                setDetails(data);
                setPlacement((p) => p ?? initialPlacement());
                setStep("board");
                window.scrollTo({ top: 0 });
              }}
            >
              <h2 className="text-lg font-semibold">Season details</h2>
              <NameSlug baseUrl={baseUrl} placeholder="Fall 2025" />
              <div className="flex flex-wrap gap-6">
                <MonthYear currentYear={currentYear} name="starts" label="Started" />
                <MonthYear currentYear={currentYear} name="ends" label="Ended" />
              </div>
              <label className="block space-y-1">
                <span className="block text-sm font-medium">Season link (optional)</span>
                <input
                  name="link_url"
                  inputMode="url"
                  autoCapitalize="none"
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900"
                />
              </label>
              <fieldset className="space-y-1 text-sm">
                <legend className="font-medium">Players per season</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="count_mode" value="exact" defaultChecked className="accent-emerald-600" />
                  Exactly enough to fill every team
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="count_mode" value="at_least" className="accent-emerald-600" />
                  At least enough (extras went undrafted)
                </label>
              </fieldset>
              <fieldset className="space-y-1 text-sm">
                <legend className="font-medium">Draft order</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="order_mode" value="fixed" defaultChecked className="accent-emerald-600" />
                  Fixed
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="order_mode" value="shuffle" className="accent-emerald-600" />
                  Random
                </label>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Sponsors</legend>
                <SponsorModeCards value={sponsorsMode} onChange={setSponsorsMode} />
                {(sponsorsMode === "add" || sponsorsMode === "own") && (
                  <p className="text-xs text-neutral-500">Add this season&apos;s own sponsors in its settings after the import.</p>
                )}
              </fieldset>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end border-t border-neutral-200 pt-3 dark:border-neutral-800">
                <button
                  type="submit"
                  disabled={unanswered > 0}
                  title={unanswered ? "Answer the questions above first" : undefined}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {unanswered ? `${unanswered} question${unanswered === 1 ? "" : "s"} to answer` : "Next: review the board"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {step === "board" && preview && s && placement && (
        <ReviewBoard
          preview={preview}
          sameAs={sameAs}
          placement={placement}
          onChange={setPlacement}
          onReset={() => setPlacement(initialPlacement())}
          onBack={() => {
            setStep("details");
            setError(null);
          }}
          onImport={importNow}
          saving={saving}
          error={error}
        />
      )}
    </div>
  );
}

/** Step 3: the board as imported; drag to fix mistakes before saving. */
function ReviewBoard({
  preview,
  sameAs,
  placement,
  onChange,
  onReset,
  onBack,
  onImport,
  saving,
  error,
}: {
  preview: SeasonImportPreview;
  sameAs: Record<string, string>;
  placement: Placement;
  onChange: (p: Placement) => void;
  onReset: () => void;
  onBack: () => void;
  onImport: () => void;
  saving: boolean;
  error: string | null;
}) {
  const s = preview.settings!;
  // "Same person" answers show the name on file
  const onFile = new Map(
    preview.questions.flatMap((q) => {
      const m = q.matches.find((x) => x.slug === sameAs[q.name]);
      return m ? [[q.name, m.name] as const] : [];
    }),
  );
  // Package-deal partners (the captain side keeps its ★)
  const inDeal = new Set(preview.packageDeals.flat());
  const players: Record<string, EditorPlayer> = Object.fromEntries(
    preview.rows.map((r) => [
      r.player,
      {
        name: onFile.get(r.player) ?? r.player,
        color: preview.positionColors[r.position],
        note: r.position || undefined,
        locked: r.captain,
        ...(!r.captain && inDeal.has(r.player) ? { marker: "deal" as const } : {}),
      },
    ]),
  );
  const position = new Map(preview.rows.map((r) => [r.player, r.position]));

  // Live checks
  const placed = Object.values(placement).filter(Boolean).length;
  const empty = s.teamCount * s.rounds - placed;
  const undrafted = preview.rows.length - placed;
  const uneven: string[] = [];
  if (s.positionsEnabled) {
    preview.teams.forEach((t, i) => {
      const counts: Record<string, number> = {};
      for (const [name, spot] of Object.entries(placement))
        if (spot?.team === i) counts[position.get(name) ?? ""] = (counts[position.get(name) ?? ""] ?? 0) + 1;
      const off = Object.entries(s.positionCounts).filter(([p, n]) => (counts[p] ?? 0) !== n);
      if (off.length) uneven.push(`${t.name}: ${off.map(([p]) => `${counts[p] ?? 0} ${p}`).join(", ")}`);
    });
  }
  const changed = preview.rows.some((r) => {
    const p = placement[r.player];
    return !p || p.team !== r.team || p.round !== r.round;
  });

  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Review the board</h2>
          <p className="text-sm text-neutral-500">
            Fix anything that came in wrong: tap a player, then tap where they go (an open spot, another player to swap with, or Undrafted
            to take them off the board). On a computer you can drag too. Captains (★) stay put.
          </p>
        </div>
        {changed && (
          <button type="button" onClick={onReset} className="rounded-lg px-3 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            Undo all changes
          </button>
        )}
      </div>

      <BoardEditor
        shape={{ teamCount: s.teamCount, rounds: s.rounds, format: s.format, reverseFinalRound: s.reverseFinalRound }}
        teams={preview.teams.map((t) => t.name)}
        players={players}
        placement={placement}
        onChange={onChange}
      />

      {(empty > 0 || uneven.length > 0 || undrafted > 0) && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-amber-700 dark:text-amber-400">
          {empty > 0 && (
            <li>
              {empty} empty spot{empty === 1 ? "" : "s"} on the board.
            </li>
          )}
          {undrafted > 0 && <li>{undrafted} undrafted: the season is saved as &ldquo;at least enough players&rdquo;.</li>}
          {uneven.map((u) => (
            <li key={u}>Positions don&apos;t match the other teams: {u}</li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap justify-between gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
        <button type="button" onClick={onBack} className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
          ← Back to details
        </button>
        <button
          type="button"
          onClick={onImport}
          disabled={saving}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving ? "Importing…" : "Import season"}
        </button>
      </div>
    </section>
  );
}
