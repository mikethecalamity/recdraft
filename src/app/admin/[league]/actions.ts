"use server";

import { refresh } from "next/cache";
import { requireLeagueAdmin } from "@/lib/auth";
import type { CountMode, DraftFormat, FieldType, FormState, OrderMode } from "@/lib/types";

// Every action re-checks that the caller admins this league; row-level security
// enforces the same thing again in the database.

export async function saveLeagueSettings(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase } = await requireLeagueAdmin(slug);

  const name = String(formData.get("name") ?? "").trim();
  const rounds = Number(formData.get("rounds"));
  if (!name) return { error: "The league needs a name." };
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 30) return { error: "Rounds must be between 1 and 30." };

  const { error } = await supabase
    .from("leagues")
    .update({
      name,
      rounds,
      format: oneOf<DraftFormat>(formData.get("format"), ["snake", "linear"], "snake"),
      reverse_final_round: formData.get("reverse_final_round") === "on",
      captain_on_team: formData.get("captain_on_team") === "on",
      count_mode: oneOf<CountMode>(formData.get("count_mode"), ["exact", "at_least"], "exact"),
      order_mode: oneOf<OrderMode>(formData.get("order_mode"), ["shuffle", "fixed"], "shuffle"),
      positions_enabled: formData.get("positions_enabled") === "on",
    })
    .eq("id", league.id);
  if (error) return { error: "Couldn't save settings." };

  refresh();
  return { message: "Saved. New seasons will start with these settings." };
}

export async function savePosition(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const id = String(formData.get("id") ?? "");

  if (formData.get("intent") === "delete") {
    const { error } = await supabase.from("positions").delete().eq("id", id).eq("league_id", league.id);
    if (error) return { error: "Couldn't remove that position." };
    refresh();
    return undefined;
  }

  const name = String(formData.get("name") ?? "").trim();
  const color = String(formData.get("color") ?? "#64748b");
  const rosterCount = Number(formData.get("roster_count"));
  if (!name) return { error: "Name the position." };
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: "Pick a color." };
  if (!Number.isInteger(rosterCount) || rosterCount < 0) return { error: "Players per team must be 0 or more." };

  const row = { name, color, roster_count: rosterCount };
  const { error } = id
    ? await supabase.from("positions").update(row).eq("id", id).eq("league_id", league.id)
    : await supabase.from("positions").insert({ ...row, league_id: league.id, sort_order: Date.now() % 2147483647 });
  if (error) return { error: error.code === "23505" ? `There's already a position called ${name}.` : "Couldn't save." };

  refresh();
  return id ? { message: "Saved." } : undefined;
}

export async function saveCustomField(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const { league, supabase } = await requireLeagueAdmin(slug);
  const id = String(formData.get("id") ?? "");

  if (formData.get("intent") === "delete") {
    const { error } = await supabase.from("custom_fields").delete().eq("id", id).eq("league_id", league.id);
    if (error) return { error: "Couldn't remove that field." };
    refresh();
    return undefined;
  }

  const name = String(formData.get("name") ?? "").trim();
  const type = oneOf<FieldType>(formData.get("type"), ["number", "text", "choice"], "text");
  const options =
    type === "choice"
      ? [...new Set(String(formData.get("options") ?? "").split(/[\n,]/).map((o) => o.trim()).filter(Boolean))]
      : [];
  if (!name) return { error: "Name the field." };
  if (type === "choice" && options.length < 2) return { error: "A choice field needs at least 2 options, separated by commas." };

  const row = { name, type, options };
  const { error } = id
    ? await supabase.from("custom_fields").update(row).eq("id", id).eq("league_id", league.id)
    : await supabase.from("custom_fields").insert({ ...row, league_id: league.id, sort_order: Date.now() % 2147483647 });
  if (error) return { error: error.code === "23505" ? `There's already a field called ${name}.` : "Couldn't save." };

  refresh();
  return id ? { message: "Saved." } : undefined;
}

function oneOf<T extends string>(value: FormDataEntryValue | null, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
