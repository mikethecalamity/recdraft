"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { importPlayers, previewImport, type ImportPreview } from "./actions";

/** CSV import: choose a file → preview what changes → confirm. */
export function ImportPlayers({ slug }: { slug: string }) {
  const router = useRouter();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Possible duplicates: line → existing slug ("same person") or "" ("new player"). */
  const [sameAs, setSameAs] = useState<Record<number, string>>({});

  function reset() {
    setCsv(null);
    setPreview(null);
    setSameAs({});
    setFileName("");
    setError(null);
  }

  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");

  async function load(text: string, name: string) {
    reset();
    setDone(null);
    setBusy(true);
    setFileName(name);
    setCsv(text);
    setPreview(await previewImport(slug, text));
    setBusy(false);
  }

  async function choose(file: File | undefined) {
    if (file) await load(await file.text(), file.name);
  }

  async function confirm() {
    if (!csv) return;
    setBusy(true);
    const result = await importPlayers(slug, csv, sameAs);
    setBusy(false);
    if (result.error) return setError(result.error);
    reset();
    setPasted("");
    setPasting(false);
    setDone(`Imported: ${result.added} added, ${result.updated} updated.`);
    router.refresh();
  }

  /** Answer a "same person?" question; the preview is recalculated with it. */
  async function answer(line: number, slugOrNew: string) {
    if (!csv) return;
    const next = { ...sameAs, [line]: slugOrNew };
    setSameAs(next);
    const updated = await previewImport(slug, csv, next);
    // Keep already-answered questions on screen so answers can be changed
    setPreview((prev) =>
      prev ? { ...updated, duplicates: prev.duplicates } : updated,
    );
  }

  const nothing = preview && !preview.added.length && !preview.changed.length;
  const unanswered =
    preview?.duplicates.filter((d) => !(d.line in sameAs)).length ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700">
          {busy && !preview ? "Reading…" : "Choose file"}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => setPasting((p) => !p)}
          aria-expanded={pasting}
          className="rounded-lg border border-neutral-300 px-4 py-2 font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          Paste
        </button>
        <a
          href={`/admin/${slug}/players/csv?file=example`}
          className="rounded-lg px-3 py-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
        >
          Download example CSV
        </a>
        <a
          href={`/admin/${slug}/players/csv?file=export`}
          className="rounded-lg px-3 py-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
        >
          Export players
        </a>
      </div>
      {pasting && (
        <div className="space-y-2">
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={8}
            autoFocus
            spellCheck={false}
            aria-label="Paste CSV or spreadsheet cells"
            placeholder={
              "first name,last name,email\nAlex,Rivera,alex@example.com\n\nOr copy cells (with the header row) straight from Excel or Google Sheets."
            }
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-sm dark:border-neutral-700 dark:bg-neutral-900"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!pasted.trim() || busy}
              onClick={() => load(pasted, "Pasted text")}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy && !preview ? "Reading…" : "Preview import"}
            </button>
          </div>
        </div>
      )}
      <p className="text-xs text-neutral-500">
        Rows with a slug update that player; rows without one are added as new
        players. Blank cells leave existing info unchanged, and you&apos;ll see
        every change before anything is saved.
      </p>
      {done && (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">{done}</p>
      )}

      {preview && (
        <div className="space-y-3 rounded-xl border border-neutral-200 p-4 text-sm dark:border-neutral-800">
          <p className="font-medium">{fileName}</p>
          {preview.errors.length > 0 && (
            <div className="space-y-1">
              <p className="font-medium text-red-600 dark:text-red-400">
                Fix these in the file, then choose it again:
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-red-600 dark:text-red-400">
                {preview.errors.slice(0, 20).map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {preview.errors.length > 20 && (
                  <li>…and {preview.errors.length - 20} more</li>
                )}
              </ul>
            </div>
          )}
          {preview.warnings.map((w) => (
            <p key={w} className="text-amber-600 dark:text-amber-400">
              {w}
            </p>
          ))}
          {!preview.errors.length && (
            <>
              {preview.duplicates.length > 0 && (
                <div className="space-y-3 rounded-lg bg-amber-50 p-3 dark:bg-amber-950/40">
                  <p className="font-medium">Are these new people?</p>
                  {preview.duplicates.map((d) => (
                    <fieldset key={d.line} className="space-y-1">
                      <legend className="text-neutral-700 dark:text-neutral-300">
                        Line {d.line}:{" "}
                        <span className="font-semibold">{d.name}</span>. You
                        already have{" "}
                        {d.matches.map((m) => m.name).join(" and ")}.
                      </legend>
                      {d.matches.map((m) => (
                        <div key={m.slug} className="space-y-1">
                          <label className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`line-${d.line}`}
                              checked={sameAs[d.line] === m.slug}
                              onChange={() => answer(d.line, m.slug)}
                              className="accent-emerald-600"
                            />
                            {sameName(m.name, d.name) ? (
                              <span>Same person as {m.name}</span>
                            ) : (
                              <span>
                                Same person, keep &ldquo;{m.name}&rdquo;{" "}
                                <span className="text-neutral-500">
                                  ({m.reason})
                                </span>
                              </span>
                            )}
                          </label>
                          {!sameName(m.name, d.name) && (
                            <label className="flex items-center gap-2">
                              <input
                                type="radio"
                                name={`line-${d.line}`}
                                checked={sameAs[d.line] === `rename:${m.slug}`}
                                onChange={() =>
                                  answer(d.line, `rename:${m.slug}`)
                                }
                                className="accent-emerald-600"
                              />
                              <span>
                                Same person, rename {m.name} to &ldquo;{d.name}
                                &rdquo;
                              </span>
                            </label>
                          )}
                        </div>
                      ))}
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`line-${d.line}`}
                          checked={sameAs[d.line] === ""}
                          onChange={() => answer(d.line, "")}
                          className="accent-emerald-600"
                        />
                        New player
                      </label>
                    </fieldset>
                  ))}
                </div>
              )}
              <Summary label="New players" names={preview.added} />
              {preview.changed.length > 0 && (
                <div className="space-y-2">
                  <p>
                    Changes to existing players:{" "}
                    <span className="font-semibold">
                      {preview.changed.length}
                    </span>
                  </p>
                  <ul className="space-y-2">
                    {preview.changed.map((p) => (
                      <li
                        key={p.slug}
                        className="rounded-lg border border-neutral-200 px-3 py-2 dark:border-neutral-800"
                      >
                        <p className="font-medium">{p.name}</p>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                          {p.changes.map((c) => (
                            <div key={c.label} className="contents">
                              <dt className="text-neutral-500">{c.label}</dt>
                              <dd className="min-w-0 break-words">
                                {c.before ? (
                                  <span className="rounded bg-red-100 px-1 text-red-700 line-through dark:bg-red-950 dark:text-red-300">
                                    {c.before}
                                  </span>
                                ) : (
                                  <span className="text-neutral-400">
                                    (blank)
                                  </span>
                                )}{" "}
                                →{" "}
                                <span className="rounded bg-emerald-100 px-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                  {c.after}
                                </span>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.unchanged > 0 && (
                <p className="text-neutral-500">
                  {preview.unchanged} existing player
                  {preview.unchanged === 1 ? "" : "s"} in the file with nothing
                  different.
                </p>
              )}
              {nothing && (
                <p className="text-neutral-500">Nothing to import.</p>
              )}
            </>
          )}
          {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={reset}
              className="rounded-lg px-4 py-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Cancel
            </button>
            {!preview.errors.length && !nothing && (
              <button
                type="button"
                onClick={confirm}
                disabled={busy || unanswered > 0}
                title={
                  unanswered ? "Answer the questions above first" : undefined
                }
                className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy
                  ? "Importing…"
                  : unanswered
                    ? `${unanswered} to answer`
                    : [
                        preview.added.length && `add ${preview.added.length}`,
                        preview.changed.length &&
                          `update ${preview.changed.length}`,
                      ]
                        .filter(Boolean)
                        .join(", ")
                        .replace(/^./, (c) => c.toUpperCase())}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Names that only differ in capitalization or spacing count as the same. */
function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return norm(a) === norm(b);
}

function Summary({ label, names }: { label: string; names: string[] }) {
  if (!names.length) return null;
  return (
    <details>
      <summary className="cursor-pointer">
        {label}: <span className="font-semibold">{names.length}</span>
      </summary>
      <p className="mt-1 text-neutral-500">{names.join(", ")}</p>
    </details>
  );
}
