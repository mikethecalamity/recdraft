import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import { PICK_SECONDS, pickSecondsLabel } from "@/lib/clock";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { MonthYear } from "@/components/month-year";
import { NameSlug } from "@/components/name-slug";
import { Card, Checkbox, ComingSoon, Field, Input, Page, Radio } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { loadSeason, loadSeasonData } from "@/lib/seasons";
import { siteOrigin } from "@/lib/site-url";
import { saveSeasonSettings } from "../../actions";
import { LogoEditor } from "../../../logo-editor";
import { SeasonSponsors } from "../../../season-sponsors";
import { loadSponsors, toSponsor } from "@/lib/sponsors";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/seasons/[season]/settings">): Promise<Metadata> {
  return leagueTitle(params, "Draft settings");
}

export default function SeasonSettingsPage({ params }: PageProps<"/[league]/admin/seasons/[season]/settings">) {
  return (
    <Suspense fallback={<Page title="Draft settings">Loading…</Page>}>
      <SeasonSettings params={params} />
    </Suspense>
  );
}

async function SeasonSettings({ params }: { params: PageProps<"/[league]/admin/seasons/[season]/settings">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const currentYear = new Date().getFullYear(); // after the request-time data above
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const [{ positions, limits }, leagueSponsors, ownSponsors] = await Promise.all([
    loadSeasonData(supabase, season),
    loadSponsors(supabase, league.id),
    loadSponsors(supabase, league.id, { id: season.id, own_sponsors: true }),
  ]);
  const locked = season.status !== "setup";
  const total = positions.reduce((sum, p) => sum + (limits[p.id] ?? p.roster_count), 0);

  return (
    <Page title="Draft settings" back={{ href: `/${league.slug}/admin/seasons/${season.slug}`, label: season.name }}>
      {season.archived_at && (
        <p className="-mt-2 text-sm text-amber-700 dark:text-amber-400">
          This season is archived, so it&apos;s read-only. Unarchive it to make changes.
        </p>
      )}
      {!season.archived_at && (
        <Card title="Logo">
          <LogoEditor slug={league.slug} logoPath={season.logo_path} season={{ slug: season.slug, leagueLogoPath: league.logo_path }} />
        </Card>
      )}
      <Card title="Sponsors">
        <SeasonSponsors
          slug={league.slug}
          seasonSlug={season.slug}
          own={season.own_sponsors}
          leagueCount={leagueSponsors.length}
          initial={ownSponsors.map(toSponsor)}
          readOnly={!!season.archived_at}
        />
      </Card>
      <ActionForm action={saveSeasonSettings.bind(null, league.slug, season.slug)} className="space-y-6">
        <fieldset disabled={!!season.archived_at} className="contents">
          <Card title="Season">
            <NameSlug baseUrl={`${await siteOrigin()}/${league.slug}`} defaultName={season.name} defaultSlug={season.slug} />
            <div className="flex flex-wrap gap-6">
              <MonthYear currentYear={currentYear} name="starts" label="Starts" value={season.starts_on} />
              <MonthYear currentYear={currentYear} name="ends" label="Ends" value={season.ends_on} />
            </div>
            <Field label="Season link (optional)" hint="Schedule, standings or sign-up page. Shown on the draft board.">
              <Input name="link_url" inputMode="url" autoCapitalize="none" defaultValue={season.link_url ?? ""} />
            </Field>
          </Card>

          <Card title="Draft rules">
            {locked && (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                The draft has started, so these are locked. Cancel the draft to change them.
              </p>
            )}
            <fieldset disabled={locked} className="space-y-5 disabled:opacity-60">
              <Field label="Teams" hint="How many captains, one team each">
                <Input name="team_count" type="number" min={2} max={64} defaultValue={season.team_count} className="max-w-28" />
              </Field>
              <Field label="Rounds" hint="Also the number of players per team">
                <Input name="rounds" type="number" min={1} max={30} defaultValue={season.rounds} className="max-w-28" />
              </Field>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Draft format</legend>
                <Radio
                  name="format"
                  value="snake"
                  label="Snake"
                  hint="Order reverses every round"
                  defaultChecked={season.format === "snake"}
                />
                <Radio
                  name="format"
                  value="linear"
                  label="Linear"
                  hint="Same order every round"
                  defaultChecked={season.format === "linear"}
                />
              </fieldset>
              <Checkbox
                name="reverse_final_round"
                label="Reverse the final round"
                hint="So the team with the #1 overall pick doesn't also get the best pick of the last round"
                defaultChecked={season.reverse_final_round}
              />
              <Checkbox
                name="captain_on_team"
                label="Captains play on their own team"
                hint="Each captain fills one roster spot in the round you set on the Captains page"
                defaultChecked={season.captain_on_team}
              />
              <ComingSoon label="Auto-draft" hint="When a captain's time runs out, draft the top available player from their queue." />
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Players this season</legend>
                <Radio
                  name="count_mode"
                  value="exact"
                  label="Exactly enough to fill every team"
                  hint={`Teams × rounds = ${season.team_count * season.rounds} players`}
                  defaultChecked={season.count_mode === "exact"}
                />
                <Radio
                  name="count_mode"
                  value="at_least"
                  label="At least enough (extras go undrafted)"
                  defaultChecked={season.count_mode === "at_least"}
                />
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Draft order</legend>
                <Radio
                  name="order_mode"
                  value="shuffle"
                  label="Shuffle"
                  hint="Random when the draft starts; you can reshuffle before the first pick"
                  defaultChecked={season.order_mode === "shuffle"}
                />
                <Radio
                  name="order_mode"
                  value="fixed"
                  label="Set manually"
                  hint="You pick the order one team at a time when starting"
                  defaultChecked={season.order_mode === "fixed"}
                />
              </fieldset>
              <Field label="Pick timer" hint="Time each captain gets per pick. You can change it from the board during the draft.">
                <select
                  name="pick_seconds"
                  defaultValue={season.pick_seconds}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {PICK_SECONDS.map((s) => (
                    <option key={s} value={s}>
                      {pickSecondsLabel(s)}
                    </option>
                  ))}
                </select>
              </Field>
              <Checkbox name="positions_enabled" label="Use positions" defaultChecked={season.positions_enabled} />
              {positions.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Players per team at each position</legend>
                  <div className="flex flex-wrap gap-3">
                    {positions.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 text-sm">
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
                        {p.name}
                        <input
                          type="number"
                          min={0}
                          name={`limit:${p.id}`}
                          placeholder="Any"
                          aria-label={`${p.name} per team (blank for any number)`}
                          defaultValue={(limits[p.id] ?? p.roster_count) || ""}
                          className="w-16 rounded-lg border border-neutral-300 bg-white px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </label>
                    ))}
                  </div>
                  <p className={`text-xs ${total <= season.rounds ? "text-neutral-500" : "text-amber-600 dark:text-amber-400"}`}>
                    Blank means any number of that position.{total > 0 && ` Counted spots: ${total} of ${season.rounds}.`}
                    {total > season.rounds && " That's more than the rounds."} Positions are added on League settings.
                  </p>
                </fieldset>
              )}
            </fieldset>
          </Card>

          <div className="flex justify-end">
            <SubmitButton>Save</SubmitButton>
          </div>
        </fieldset>
      </ActionForm>
    </Page>
  );
}
