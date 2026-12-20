import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { MonthYear } from "@/components/month-year";
import { NameSlug } from "@/components/name-slug";
import { Card, Checkbox, Field, Input, Page, Select } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { compareSeasons } from "@/lib/seasons";
import { siteOrigin } from "@/lib/site-url";
import type { Season } from "@/lib/types";
import { createSeason } from "../season-actions";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/new">): Promise<Metadata> {
  return leagueTitle(params, "New season");
}

export default function NewSeasonPage({ params }: PageProps<"/[league]/admin/seasons/new">) {
  return (
    <Suspense fallback={<Page title="New season">Loading…</Page>}>
      <NewSeason params={params} />
    </Suspense>
  );
}

async function NewSeason({ params }: { params: PageProps<"/[league]/admin/seasons/new">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const currentYear = new Date().getFullYear(); // after the request-time data above
  const { data } = await supabase.from("seasons").select("*").eq("league_id", league.id).returns<Season[]>();
  // Imported seasons work as a starting point too
  const seasons = (data ?? []).slice().sort(compareSeasons);
  const latest = seasons.at(-1);

  return (
    <Page title="New season" back={{ href: `/${league.slug}/admin`, label: league.name }}>
      <Card>
        <ActionForm action={createSeason.bind(null, league.slug)} className="space-y-5">
          <NameSlug baseUrl={`${await siteOrigin()}/${league.slug}`} />
          <div className="flex flex-wrap gap-6">
            <MonthYear currentYear={currentYear} name="starts" label="Starts" />
            <MonthYear currentYear={currentYear} name="ends" label="Ends" />
          </div>
          <Field label="Season link (optional)" hint="Schedule, standings or sign-up page. Shown on the draft board.">
            <Input name="link_url" inputMode="url" autoCapitalize="none" placeholder="https://yourleague.com/spring" />
          </Field>

          {seasons.length > 0 ? (
            <fieldset className="space-y-3 rounded-lg bg-neutral-50 p-4 dark:bg-neutral-900">
              <legend className="sr-only">Starting point</legend>
              <Field label="Start from" hint="Draft settings and position counts are copied, and you can change them after.">
                <Select name="copy_from" defaultValue={latest?.id}>
                  {seasons
                    .slice()
                    .reverse()
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.is_historical ? " (imported)" : ""}
                      </option>
                    ))}
                  <option value="">League settings (blank season)</option>
                </Select>
              </Field>
              <Checkbox
                name="copy_roster"
                defaultChecked
                label="Also copy its players, positions, captains and package deals"
                hint="Uncheck players who are sitting out on the next screen. Ignored when starting from league settings."
              />
            </fieldset>
          ) : (
            <input type="hidden" name="copy_from" value="" />
          )}

          <div className="flex justify-end border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <SubmitButton>Create season</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </Page>
  );
}
