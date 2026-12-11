"use client";

import { useState } from "react";
import { usePager } from "@/components/pager";

export type LeagueRow = {
  id: string;
  name: string;
  slug: string;
  created: string;
  owners: string[];
  admins: number;
  seasons: number;
  active: number;
  drafting: boolean;
  players: number;
};

/** Every league on the site, searchable by name, address or owner email. */
export function LeaguesTable({ rows }: { rows: LeagueRow[] }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const matches = term ? rows.filter((r) => [r.name, r.slug, ...r.owners].some((v) => v.toLowerCase().includes(term))) : rows;
  const { shown, controls, resetPage } = usePager(matches, rows.length);
  return (
    <div className="space-y-3">
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          resetPage();
        }}
        placeholder="Search by league, address or owner email"
        aria-label="Search leagues"
        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900"
      />
      {matches.length ? (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {shown.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {r.name} <span className="font-normal text-neutral-500">/{r.slug}</span>
                  {r.drafting && (
                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                      Drafting now
                    </span>
                  )}
                </p>
                <p className="text-sm text-neutral-500">
                  {r.owners.length ? `Owner: ${r.owners.join(", ")}` : "No owner"} · {r.admins} admin{r.admins === 1 ? "" : "s"} ·{" "}
                  {r.players} player{r.players === 1 ? "" : "s"} · {r.active} active of {r.seasons} season{r.seasons === 1 ? "" : "s"} ·
                  since {new Date(r.created).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                </p>
              </div>
              <div className="flex gap-3 text-sm">
                <a href={`/${r.slug}`} className="text-neutral-500 hover:underline">
                  Public page
                </a>
                <a href={`/${r.slug}/admin`} className="font-medium text-violet-700 hover:underline dark:text-violet-400">
                  Open as admin
                </a>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {matches.length ? controls : <p className="text-sm text-neutral-500">{rows.length ? "No leagues match." : "No leagues yet."}</p>}
    </div>
  );
}
