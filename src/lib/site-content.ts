import "server-only";
import { createClient } from "./supabase/server";

/** Text shown on the About page until a site admin changes it. */
export const DEFAULT_ABOUT = `RecDraft runs live drafts for rec leagues. Captains pick their teams from their phones while everyone watches the board fill in, whether you're all in the same bar or spread across town.

It started with a volleyball league that wanted its draft night to run smoothly: snake or straight order, captains who play, package deals, position limits, and a record of who went where every season.

## What it does

- A live draft board anyone can follow, with team and player views
- Captains draft from their phones with a login link, no app to install
- League settings for rounds, teams, positions, captains and package deals
- Player history across seasons, including drafts from before RecDraft
- Contact info that only admins and captains can see`;

export async function siteContent(key: "about"): Promise<{ body: string; updatedAt: string | null; updatedBy: string | null }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("site_content")
    .select("body, updated_at, updated_by")
    .eq("key", key)
    .maybeSingle<{ body: string; updated_at: string; updated_by: string | null }>();
  return data ? { body: data.body, updatedAt: data.updated_at, updatedBy: data.updated_by } : { body: DEFAULT_ABOUT, updatedAt: null, updatedBy: null };
}
