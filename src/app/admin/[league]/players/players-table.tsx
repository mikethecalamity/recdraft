"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AddButton, focusLeft, inputClass, SaveBar, StatusText, TrashButton, type RowStatus } from "@/components/autosave";
import type { NameMatch } from "@/lib/name-match";
import { initials, photoUrl } from "@/lib/photos";
import type { CustomField, PlayerWithContact } from "@/lib/types";
import { deletePlayer, savePlayerRow } from "./actions";

type Row = {
  key: string;
  id?: string;
  slug?: string;
  photo_path: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  fields: Record<string, string>;
  dirty: boolean;
  status: RowStatus;
  /** Similar existing players, waiting for "new person?" answer */
  matches?: NameMatch[];
  confirmedNew?: boolean;
};

function toRow(p: PlayerWithContact): Row {
  return {
    key: p.id,
    id: p.id,
    slug: p.slug,
    photo_path: p.photo_path,
    first_name: p.first_name,
    last_name: p.last_name,
    email: p.player_contacts?.email ?? "",
    phone: p.player_contacts?.phone ?? "",
    fields: Object.fromEntries(Object.entries(p.field_values).map(([k, v]) => [k, String(v)])),
    dirty: false,
    status: { state: "idle" },
  };
}

const cell = `${inputClass} w-full min-w-0 py-1.5 text-sm`;

/** Spreadsheet-style editing: every cell is editable; a row saves when you leave it. */
export function PlayersTable({ slug, fields, initial }: { slug: string; fields: CustomField[]; initial: PlayerWithContact[] }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map(toRow));
  const rowsRef = useRef(rows);
  const [query, setQuery] = useState("");
  const [focusKey, setFocusKey] = useState<string | null>(null);

  function commitRows(next: Row[]) {
    rowsRef.current = next;
    setRows(next);
  }
  function update(key: string, patch: Partial<Row> | ((r: Row) => Partial<Row>)) {
    commitRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...(typeof patch === "function" ? patch(r) : patch) } : r)));
  }
  function remove(key: string) {
    commitRows(rowsRef.current.filter((r) => r.key !== key));
  }

  function add() {
    const key = `new-${crypto.randomUUID()}`;
    commitRows([
      ...rowsRef.current,
      { key, photo_path: null, first_name: "", last_name: "", email: "", phone: "", fields: {}, dirty: true, status: { state: "idle" } },
    ]);
    setQuery("");
    setFocusKey(key);
  }

  async function commit(key: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row || !row.dirty || row.status.state === "saving" || row.matches) return;

    if (!row.first_name.trim()) {
      const blank = !row.last_name && !row.email && !row.phone && Object.values(row.fields).every((v) => !v);
      if (!row.id && blank) remove(key);
      else update(key, { status: { state: "error", error: "First name is required." } });
      return;
    }

    update(key, { status: { state: "saving" }, dirty: false });
    const result = await savePlayerRow(slug, {
      id: row.id,
      first_name: row.first_name,
      last_name: row.last_name,
      email: row.email,
      phone: row.phone,
      field_values: row.fields,
      confirmedNew: row.confirmedNew,
    });
    if (result.possibleMatches) {
      update(key, { dirty: true, matches: result.possibleMatches, status: { state: "idle" } });
      return;
    }
    if (result.error) {
      update(key, { dirty: true, status: { state: "error", error: result.error } });
      return;
    }
    update(key, { id: result.id, slug: result.slug, status: { state: "saved" } });
    setTimeout(() => {
      if (rowsRef.current.find((r) => r.key === key)?.status.state === "saved") update(key, { status: { state: "idle" } });
    }, 1500);
  }

  /** Answer to "is this a new person?" */
  function answerNew(key: string) {
    update(key, { matches: undefined, confirmedNew: true });
    commit(key);
  }

  async function saveAll() {
    await Promise.all(rowsRef.current.filter((r) => r.dirty).map((r) => commit(r.key)));
    return !rowsRef.current.some((r) => r.dirty || r.status.state === "error");
  }

  async function destroy(row: Row) {
    if (!row.id) return remove(row.key);
    if (!confirm(`Delete ${row.first_name} ${row.last_name}? This can't be undone.`)) return;
    const result = await deletePlayer(slug, row.id);
    if (result.error) update(row.key, { status: { state: "error", error: result.error } });
    else remove(row.key);
  }

  const q = query.trim().toLowerCase();
  const visible = q
    ? rows.filter((r) => r.dirty || `${r.first_name} ${r.last_name} ${r.email}`.toLowerCase().includes(q))
    : rows;

  // Fixed widths: the table scrolls sideways on phones instead of squashing cells
  const columns = `2.5rem 7.5rem 7.5rem 12rem 8rem ${fields.map((f) => (f.type === "text" ? "9rem" : "6.5rem")).join(" ")} 2.25rem`;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${rows.length} players`}
          aria-label="Search players"
          className={`${inputClass} w-full max-w-xs`}
        />
      </div>

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="min-w-max space-y-1">
          <div className="grid items-end gap-1.5 px-1 text-xs font-medium text-neutral-500" style={{ gridTemplateColumns: columns }}>
            <span />
            <span>First name</span>
            <span>Last name</span>
            <span>Email</span>
            <span>Phone</span>
            {fields.map((f) => (
              <span key={f.id}>{f.name}</span>
            ))}
            <span />
          </div>

          {visible.map((row) => (
            <div key={row.key} onBlur={(e) => focusLeft(e) && commit(row.key)} className="rounded-lg px-1 py-1 focus-within:bg-neutral-50 dark:focus-within:bg-neutral-900">
              <div className="grid items-center gap-1.5" style={{ gridTemplateColumns: columns }}>
                <Avatar row={row} slug={slug} />
                <input
                  value={row.first_name}
                  placeholder="First"
                  aria-label="First name"
                  autoFocus={focusKey === row.key}
                  onChange={(e) => update(row.key, { first_name: e.target.value, dirty: true })}
                  className={cell}
                />
                <input
                  value={row.last_name}
                  placeholder="Last"
                  aria-label="Last name"
                  onChange={(e) => update(row.key, { last_name: e.target.value, dirty: true })}
                  className={cell}
                />
                <input
                  type="email"
                  value={row.email}
                  aria-label="Email"
                  onChange={(e) => update(row.key, { email: e.target.value, dirty: true })}
                  className={cell}
                />
                <input
                  type="tel"
                  value={row.phone}
                  aria-label="Phone"
                  onChange={(e) => update(row.key, { phone: e.target.value, dirty: true })}
                  className={cell}
                />
                {fields.map((f) => (
                  <FieldCell
                    key={f.id}
                    field={f}
                    value={row.fields[f.id] ?? ""}
                    onChange={(v) => update(row.key, (r) => ({ fields: { ...r.fields, [f.id]: v }, dirty: true }))}
                  />
                ))}
                <TrashButton label={`Delete ${row.first_name || "player"}`} onClick={() => destroy(row)} />
              </div>
              {row.matches && (
                <div className="ml-12 mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/40">
                  <span>
                    You already have{" "}
                    {row.matches.map((m, i) => (
                      <span key={m.slug}>
                        {i > 0 && " and "}
                        <Link href={`/admin/${slug}/players/${m.slug}`} className="font-semibold underline">
                          {m.name}
                        </Link>
                      </span>
                    ))}
                    . Is {row.first_name} {row.last_name} a new person?
                  </span>
                  <button
                    type="button"
                    onClick={() => answerNew(row.key)}
                    className="rounded-lg bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-700"
                  >
                    Yes, add them
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(row.key)}
                    className="rounded-lg px-3 py-1 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    No, discard this row
                  </button>
                </div>
              )}
              {row.status.state !== "idle" && (
                <div className="pl-12 pt-1">
                  <StatusText status={row.status} />
                </div>
              )}
            </div>
          ))}
          {visible.length === 0 && (
            <p className="px-1 py-6 text-sm text-neutral-500">{rows.length ? "No players match that search." : "No players yet."}</p>
          )}
        </div>
      </div>

      <SaveBar onSave={saveAll}>
        <AddButton onClick={add}>Add player</AddButton>
      </SaveBar>
    </div>
  );
}

function FieldCell({ field, value, onChange }: { field: CustomField; value: string; onChange: (v: string) => void }) {
  if (field.type === "choice") {
    return (
      <select value={value} aria-label={field.name} onChange={(e) => onChange(e.target.value)} className={cell}>
        <option value="">—</option>
        {field.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      type={field.type === "number" ? "number" : "text"}
      inputMode={field.type === "number" ? "decimal" : undefined}
      value={value}
      aria-label={field.name}
      onChange={(e) => onChange(e.target.value)}
      className={cell}
    />
  );
}

function Avatar({ row, slug }: { row: Row; slug: string }) {
  const url = photoUrl(row.photo_path);
  const inner = url ? (
    // eslint-disable-next-line @next/next/no-img-element -- small Supabase Storage thumbnails
    <img src={url} alt="" className="h-9 w-9 rounded-full object-cover" />
  ) : (
    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-200 text-xs font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
      {initials(row.first_name, row.last_name)}
    </span>
  );
  if (!row.slug) return inner;
  return (
    <Link href={`/admin/${slug}/players/${row.slug}`} title="Open player page" aria-label={`Open ${row.first_name}'s page`}>
      {inner}
    </Link>
  );
}
