"use client";

import { useRef, useState, useTransition } from "react";
import { MonthYear } from "@/components/month-year";
import { NameSlug } from "@/components/name-slug";
import { importSeason, previewSeasonImport, type SeasonImportPreview } from "./actions";

const card = "space-y-4 rounded-xl border border-neutral-200 p-4 sm:p-6 dark:border-neutral-800";
const button = "rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";

/** Import a past season's draft: file or paste → preview and questions → settings → import. */
export function ImportSeason({ leagueSlug, baseUrl, currentYear }: { leagueSlug: string; baseUrl: string; currentYear: number }) {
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

  function load(text: string, name: string) {
    setError(null);
    setSameAs({});
    setCsv(text);
    setSource(name);
    startReading(async () => setPreview(await previewSeasonImport(leagueSlug, text)));
  }

  const unanswered = preview?.questions.filter((q) => !(q.name in sameAs)).length ?? 0;
  const s = preview?.settings;

  return (
    <div className="space-y-6">
      <section className={card}>
        <p className="text-sm text-neutral-500">
          One row per pick: <span className="font-mono">Pick, Team, Player, Position, Captain, Package deal</span>. Mark
          captains with &ldquo;Captain&rdquo;, and put a package-deal partner&apos;s name in the last column.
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
        </div>
        {pasting && (
          <div className="space-y-2">
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={8}
              spellCheck={false}
              aria-label="Paste the draft"
              placeholder={"Pick,Team,Player,Position,Captain,Package deal\n1,Fuzzy Dice (Meanix),Caitlin Drewes,Setter,,\n5,Cobra Ty (Tyler),Tyler Holl,Setter,Captain,"}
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
        <>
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
                      {preview.linked} matched to existing players · {preview.added.length} new (added to your player list,
                      name only)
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
                      <p className="text-neutral-600 dark:text-neutral-300">{preview.packageDeals.map(([a, b]) => `${a} 🔗 ${b}`).join(" · ")}</p>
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
                startSaving(async () => {
                  setError(null);
                  const r = await importSeason(leagueSlug, csv, sameAs, data);
                  if (r?.error) setError(r.error);
                });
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
                  Set manually
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="order_mode" value="shuffle" className="accent-emerald-600" />
                  Shuffle
                </label>
              </fieldset>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end border-t border-neutral-200 pt-3 dark:border-neutral-800">
                <button
                  type="submit"
                  disabled={saving || unanswered > 0}
                  title={unanswered ? "Answer the questions above first" : undefined}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? "Importing…" : unanswered ? `${unanswered} question${unanswered === 1 ? "" : "s"} to answer` : "Import season"}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
