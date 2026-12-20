import { TRADE_APPROVAL_OPTIONS, tradeApprovalOf } from "@/lib/trade-approval";
import type { Metadata } from "next";
import { Segmented } from "@/components/segmented";
import { Stepper } from "@/components/stepper";
import { leagueTitle } from "@/lib/titles";
import { PICK_SECONDS, pickSecondsLabel, TIMER_OFF } from "@/lib/clock";
import { Suspense } from "react";
import { AutoSaveForm } from "@/components/form";
import { MonthYear } from "@/components/month-year";
import { NameSlug } from "@/components/name-slug";
import { Card, ComingSoon, Field, Input, Page, Switch } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { loadSeason, loadSeasonData } from "@/lib/seasons";
import { siteOrigin } from "@/lib/site-url";
import { saveSeasonSettings } from "../../season-actions";
import { LogoEditor } from "../../../logo-editor";
import { SeasonSponsors } from "../../../season-sponsors";
import { loadSeasonOwnSponsors, sponsorsModeOf, toSponsor } from "@/lib/sponsors";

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
  const [{ positions, limits }, ownSponsors] = await Promise.all([
    loadSeasonData(supabase, season),
    loadSeasonOwnSponsors(supabase, league.id, season.id),
  ]);
  const locked = season.status !== "setup";
  // A season that has its own counts (every season except one that predates positions) shows blank for a position it
  // doesn't count, not the league's number (imported seasons only count the positions in their file)
  const ownCounts = Object.keys(limits).length > 0;
  const countOf = (p: { id: string; roster_count: number }) => limits[p.id] ?? (ownCounts ? 0 : p.roster_count);
  const total = positions.reduce((sum, p) => sum + countOf(p), 0);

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
      <AutoSaveForm action={saveSeasonSettings.bind(null, league.slug, season.slug)} className="space-y-6">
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
                The draft has started, so these are locked. Reset the draft to change them.
              </p>
            )}
            <fieldset disabled={locked} className="space-y-5 disabled:opacity-60">
              <Field label="Teams" hint="How many captains, one team each">
                <Stepper name="team_count" label="Teams" min={2} max={64} defaultValue={season.team_count} />
              </Field>
              <Field label="Rounds" hint="Also the number of players per team">
                <Stepper name="rounds" label="Rounds" min={1} max={30} defaultValue={season.rounds} />
              </Field>
              <Segmented
                name="format"
                label="Draft format"
                defaultValue={season.format}
                options={[
                  {
                    value: "snake",
                    label: "Snake",
                    hint: "The order reverses every round: the team that picks last in round 1 picks first in round 2, so early and late picks even out.",
                  },
                  {
                    value: "linear",
                    label: "Linear",
                    hint: "Same order every round: the team with the first pick picks first in every round.",
                  },
                ]}
              />
              <Switch
                name="reverse_final_round"
                label="Reverse the final round"
                hint="So the team with the #1 overall pick doesn't also get the best pick of the last round"
                defaultChecked={season.reverse_final_round}
              />
              <Switch
                name="captain_on_team"
                label="Captains play on their own team"
                hint="Each captain fills one roster spot in the round you set on the Captains page"
                defaultChecked={season.captain_on_team}
              />
              <ComingSoon label="Auto-draft" hint="When a captain's time runs out, draft the top available player from their queue." />
              <Segmented
                name="count_mode"
                label="Players this season"
                defaultValue={season.count_mode}
                options={[
                  {
                    value: "exact",
                    label: "Exactly enough",
                    hint: `Teams × rounds = ${season.team_count * season.rounds} players, including captains. Everyone checked in gets drafted.`,
                  },
                  {
                    value: "at_least",
                    label: "At least enough",
                    hint: "Check in as many players as you like. The draft ends when every team is full, and the rest go undrafted.",
                  },
                ]}
              />
              <Segmented
                name="order_mode"
                label="Draft order"
                defaultValue={season.order_mode}
                options={[
                  {
                    value: "shuffle",
                    label: "Random",
                    hint: "RecDraft picks a random order when the draft starts. You can reshuffle until the first pick.",
                  },
                  { value: "fixed", label: "Fixed", hint: "You choose the order team by team when you start the draft." },
                ]}
              />
              <Segmented
                name="pick_seconds"
                label="Pick timer"
                defaultValue={String(season.pick_seconds)}
                options={[TIMER_OFF, ...PICK_SECONDS].map((s) => ({
                  value: String(s),
                  label: pickSecondsLabel(s),
                  hint:
                    s === TIMER_OFF
                      ? "No pick timer: the board shows no timer or Start button, for admins or anyone else."
                      : "Time each captain gets per pick. You can change it from the board during the draft.",
                }))}
              />
              <Switch name="positions_enabled" label="Use positions" defaultChecked={season.positions_enabled} />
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
                          defaultValue={countOf(p) || ""}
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

          <Card title="Trades">
            <Segmented
              name="trade_approval"
              label="Trade approval"
              defaultValue={tradeApprovalOf(season)}
              options={TRADE_APPROVAL_OPTIONS}
            />
          </Card>
        </fieldset>
      </AutoSaveForm>
      <Card title="Sponsors">
        <SeasonSponsors
          slug={league.slug}
          seasonSlug={season.slug}
          mode={sponsorsModeOf(season)}
          initial={ownSponsors.map(toSponsor)}
          readOnly={!!season.archived_at}
        />
      </Card>
    </Page>
  );
}
