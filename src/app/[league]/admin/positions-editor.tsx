"use client";

import { useRef, useState } from "react";
import {
  AddButton,
  inputClass,
  SaveBar,
  focusLeft,
  StatusText,
  TrashButton,
  type RowStatus,
} from "@/components/autosave";
import type { Position } from "@/lib/types";
import { deletePosition, savePosition } from "./actions";
import { uid } from "@/lib/uid";

type Row = {
  key: string;
  id?: string;
  name: string;
  color: string; // #rrggbb
  count: string;
  dirty: boolean;
  status: RowStatus;
};

const PALETTE = ["#3b82f6", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];

function toRow(p: Position): Row {
  return {
    key: p.id,
    id: p.id,
    name: p.name,
    color: p.color,
    count: p.roster_count ? String(p.roster_count) : "", // blank = any number
    dirty: false,
    status: { state: "idle" },
  };
}

/** Positions with auto-save: edits save when you click away from the row. */
export function PositionsEditor({ slug, rounds, initial }: { slug: string; rounds: number; initial: Position[] }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map(toRow));
  const rowsRef = useRef(rows);
  /** Keep state (for rendering) and the ref (for async save handlers) in step. */
  function commitRows(next: Row[]) {
    rowsRef.current = next;
    setRows(next);
  }
  const [focusKey, setFocusKey] = useState<string | null>(null);

  function update(key: string, patch: Partial<Row>) {
    commitRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function remove(key: string) {
    commitRows(rowsRef.current.filter((r) => r.key !== key));
  }

  function add() {
    const key = `new-${uid()}`;
    const color = PALETTE[rowsRef.current.length % PALETTE.length];
    commitRows([
      ...rowsRef.current,
      { key, name: "", color, count: "", dirty: true, status: { state: "idle" } },
    ]);
    setFocusKey(key);
  }

  async function commit(key: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row) return;

    if (!row.dirty || row.status.state === "saving") return;

    if (!row.name.trim()) {
      if (!row.id) remove(key); // an untouched new row just disappears
      else update(key, { status: { state: "error", error: "Name the position." } });
      return;
    }

    update(key, { status: { state: "saving" }, dirty: false });
    const result = await savePosition(slug, { id: row.id, name: row.name, color: row.color, roster_count: Number(row.count) || 0 });
    if (result.error) {
      update(key, { dirty: true, status: { state: "error", error: result.error } });
      return;
    }
    update(key, { id: result.id, status: { state: "saved" } });
    setTimeout(() => {
      const current = rowsRef.current.find((r) => r.key === key);
      if (current?.status.state === "saved") update(key, { status: { state: "idle" } });
    }, 1500);
  }

  /** Save button: saves every row that still has unsaved edits. */
  async function saveAll() {
    await Promise.all(rowsRef.current.filter((r) => r.dirty).map((r) => commit(r.key)));
    return !rowsRef.current.some((r) => r.dirty || r.status.state === "error");
  }

  async function destroy(row: Row) {
    if (!row.id) return remove(row.key);
    if (!confirm(`Delete ${row.name}? Players set to ${row.name} will have no position.`)) return;
    const result = await deletePosition(slug, row.id);
    if (result.error) update(row.key, { status: { state: "error", error: result.error } });
    else remove(row.key);
  }

  const total = rows.reduce((sum, r) => sum + (Number(r.count) || 0), 0);

  return (
    <div className="space-y-3">
      <p className={`text-sm ${total <= rounds ? "text-neutral-500" : "text-amber-600 dark:text-amber-400"}`}>
        Set &ldquo;Per team&rdquo; to give every team exactly that many of a position, or leave it blank for any number.
        {total > 0 && ` Counted spots: ${total} of ${rounds}.`}
        {total > rounds && " That's more than the rounds, so lower a count or add rounds."}
      </p>

      {rows.length > 0 && (
        <div className="grid grid-cols-[2.5rem_1fr_4rem_2.25rem] items-center gap-2 text-xs font-medium text-neutral-500">
          <span />
          <span>Name</span>
          <span>Per team</span>
          <span />
        </div>
      )}

      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.key} onBlur={(e) => focusLeft(e) && commit(row.key)}>
            <div className="grid grid-cols-[2.5rem_1fr_4rem_2.25rem] items-center gap-2">
              <input
                type="color"
                value={row.color}
                aria-label={`${row.name || "Position"} color`}
                onChange={(e) => update(row.key, { color: e.target.value, dirty: true })}
                className="h-10 w-10 cursor-pointer rounded-lg border border-neutral-300 bg-transparent p-0.5 dark:border-neutral-700"
              />
              <input
                value={row.name}
                placeholder="Position"
                aria-label="Position name"
                autoFocus={focusKey === row.key}
                onChange={(e) => update(row.key, { name: e.target.value, dirty: true })}
                className={`${inputClass} w-full min-w-0`}
              />
              <input
                type="number"
                min={0}
                value={row.count}
                placeholder="Any"
                aria-label="Players per team (blank for any number)"
                onChange={(e) => update(row.key, { count: e.target.value, dirty: true })}
                className={`${inputClass} w-full`}
              />
              <TrashButton label={`Delete ${row.name || "position"}`} onClick={() => destroy(row)} />
            </div>
            <div className="h-4 pl-1">
              <StatusText status={row.status} />
            </div>
          </li>
        ))}
      </ul>

      <SaveBar onSave={saveAll}>
        <AddButton onClick={add}>Add position</AddButton>
      </SaveBar>
    </div>
  );
}
