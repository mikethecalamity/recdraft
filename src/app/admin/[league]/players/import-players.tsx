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

  async function choose(file: File | undefined) {
    if (!file) return;
    reset();
    setDone(null);
    setBusy(true);
    const text = await file.text();
    setFileName(file.name);
    setCsv(text);
    setPreview(await previewImport(slug, text));
    setBusy(false);
  }

  async function confirm() {
    if (!csv) return;
    setBusy(true);
    const result = await importPlayers(slug, csv, sameAs);
    setBusy(false);
    if (result.error) return setError(result.error);
    reset();
    setDone(`Imported: ${result.added} added, ${result.updated} updated.`);
    router.refresh();
  }

  const nothing = preview && !preview.added.length && !preview.updated.length;
  const unanswered = preview?.duplicates.filter((d) => !(d.line in sameAs)).length ?? 0;
  // Rows answered "same person" move from new to updated
  const merged = Object.values(sameAs).filter(Boolean).length;
  const total = preview ? preview.added.length + preview.updated.length : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700">
          {busy && !preview ? "Reading…" : "Import CSV"}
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
        <a href={`/admin/${slug}/players/csv?file=example`} className="rounded-lg px-3 py-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950">
          Download example CSV
        </a>
        <a href={`/admin/${slug}/players/csv?file=export`} className="rounded-lg px-3 py-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950">
          Export players
        </a>
      </div>
      <p className="text-xs text-neutral-500">
        Rows with a slug update that player; rows without one are added as new players. Blank cells leave existing info
        unchanged.
      </p>
      {done && <p className="text-sm text-emerald-700 dark:text-emerald-400">{done}</p>}

      {preview && (
        <div className="space-y-3 rounded-xl border border-neutral-200 p-4 text-sm dark:border-neutral-800">
          <p className="font-medium">{fileName}</p>
          {preview.errors.length > 0 && (
            <div className="space-y-1">
              <p className="font-medium text-red-600 dark:text-red-400">Fix these in the file, then choose it again:</p>
              <ul className="list-disc space-y-0.5 pl-5 text-red-600 dark:text-red-400">
                {preview.errors.slice(0, 20).map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {preview.errors.length > 20 && <li>…and {preview.errors.length - 20} more</li>}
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
                        Line {d.line}: <span className="font-semibold">{d.name}</span>. You already have{" "}
                        {d.matches.map((m) => m.name).join(" and ")}.
                      </legend>
                      {d.matches.map((m) => (
                        <label key={m.slug} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`line-${d.line}`}
                            checked={sameAs[d.line] === m.slug}
                            onChange={() => setSameAs((a) => ({ ...a, [d.line]: m.slug }))}
                            className="accent-emerald-600"
                          />
                          Same person as {m.name} <span className="text-neutral-500">({m.reason}), update them</span>
                        </label>
                      ))}
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`line-${d.line}`}
                          checked={sameAs[d.line] === ""}
                          onChange={() => setSameAs((a) => ({ ...a, [d.line]: "" }))}
                          className="accent-emerald-600"
                        />
                        New player
                      </label>
                    </fieldset>
                  ))}
                </div>
              )}
              <p>
                New players: <span className="font-semibold">{preview.added.length - merged}</span> · Updated:{" "}
                <span className="font-semibold">{preview.updated.length + merged}</span>
              </p>
              <Summary label="New players (from the file)" names={preview.added} />
              <Summary label="Updated players" names={preview.updated} />
              {nothing && <p className="text-neutral-500">Nothing to import.</p>}
            </>
          )}
          {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={reset} className="rounded-lg px-4 py-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              Cancel
            </button>
            {!preview.errors.length && !nothing && (
              <button
                type="button"
                onClick={confirm}
                disabled={busy || unanswered > 0}
                title={unanswered ? "Answer the questions above first" : undefined}
                className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy ? "Importing…" : unanswered ? `${unanswered} to answer` : `Import ${total} players`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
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
