import type { Metadata } from "next";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Checkbox, ComingSoon, Field, Input, Page, Radio } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import type { CustomField, League, Position } from "@/lib/types";
import { saveLeagueSettings } from "../actions";
import { FieldsEditor } from "../fields-editor";
import { LogoEditor } from "../logo-editor";
import { PositionsEditor } from "../positions-editor";
import { SponsorsEditor } from "../sponsors-editor";
import { loadSponsors, toSponsor } from "@/lib/sponsors";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/settings">): Promise<Metadata> {
  return leagueTitle(params, "Settings");
}

export default function LeagueSettingsPage({ params }: PageProps<"/[league]/admin/settings">) {
  return (
    <Suspense fallback={<Page title="Settings">Loading…</Page>}>
      <LeagueAdmin params={params} />
    </Suspense>
  );
}

async function LeagueAdmin({ params }: { params: PageProps<"/[league]/admin/settings">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const [{ data: positions }, { data: fields }, sponsors] = await Promise.all([
    supabase.from("positions").select("*").eq("league_id", league.id).order("sort_order").returns<Position[]>(),
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
    loadSponsors(supabase, league.id),
  ]);

  return (
    <Page title="Settings" back={{ href: `/${league.slug}/admin`, label: league.name }}>
      <p className="text-sm text-neutral-500">
        These are the league&apos;s defaults. Each new season starts with them and can change them for that season.
      </p>
      <Card title="Logo">
        <LogoEditor slug={league.slug} logoPath={league.logo_path} />
      </Card>
      <LeagueSettings league={league} />
      {league.positions_enabled && (
        <Card title="Positions">
          <PositionsEditor slug={league.slug} rounds={league.rounds} initial={positions ?? []} />
        </Card>
      )}
      <Card title="Player info fields">
        <p className="text-sm text-neutral-500">Extra info for every player, shown on their card and usable as filters during the draft.</p>
        <FieldsEditor slug={league.slug} initial={fields ?? []} />
      </Card>
      <Card title="Sponsors">
        <p className="text-sm text-neutral-500">
          Shown at the bottom of the league page and every draft board, in this order. A season can use its own list instead (in its Draft
          settings).
        </p>
        <SponsorsEditor slug={league.slug} initial={sponsors.map(toSponsor)} />
      </Card>
    </Page>
  );
}

function LeagueSettings({ league }: { league: League }) {
  return (
    <Card title="League settings">
      <ActionForm action={saveLeagueSettings.bind(null, league.slug)} className="space-y-5">
        <Field label="League name">
          <Input name="name" defaultValue={league.name} required />
        </Field>
        <Field label="League homepage (optional)" hint="Your league's own website. Shown on draft boards.">
          <Input
            name="homepage_url"
            inputMode="url"
            autoCapitalize="none"
            defaultValue={league.homepage_url ?? ""}
            placeholder="https://yourleague.com"
          />
        </Field>
        <Checkbox
          name="show_photos"
          label="Show player photos on draft boards"
          hint="Off shows initials instead, on public boards and in drafts. Photos stay on file and on admin pages."
          defaultChecked={league.show_photos !== false}
        />
        <ComingSoon
          label="Youth mode"
          hint="For leagues with kids: tighter limits on what the public sees. Applies to every season and can't be changed per season."
        />
        <Field label="Teams" hint="How many captains, one team each">
          <Input name="team_count" type="number" min={2} max={64} defaultValue={league.team_count} className="max-w-28" />
        </Field>
        <Field label="Rounds" hint="Also the number of players per team">
          <Input name="rounds" type="number" min={1} max={30} defaultValue={league.rounds} className="max-w-28" />
        </Field>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Draft format</legend>
          <Radio name="format" value="snake" label="Snake" hint="Order reverses every round" defaultChecked={league.format === "snake"} />
          <Radio name="format" value="linear" label="Linear" hint="Same order every round" defaultChecked={league.format === "linear"} />
        </fieldset>

        <Checkbox
          name="reverse_final_round"
          label="Reverse the final round"
          hint="So the team with the #1 overall pick doesn't also get the best pick of the last round"
          defaultChecked={league.reverse_final_round}
        />
        <Checkbox
          name="captain_on_team"
          label="Captains play on their own team"
          hint="The captain fills one roster spot, in a round you choose per season. Turn off if captains only coach."
          defaultChecked={league.captain_on_team}
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Players per season</legend>
          <Radio
            name="count_mode"
            value="exact"
            label="Exactly enough to fill every team"
            hint={`Teams × rounds = ${league.team_count * league.rounds} players, including captains`}
            defaultChecked={league.count_mode === "exact"}
          />
          <Radio
            name="count_mode"
            value="at_least"
            label="At least enough (extras go undrafted)"
            defaultChecked={league.count_mode === "at_least"}
          />
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Draft order</legend>
          <Radio
            name="order_mode"
            value="shuffle"
            label="Shuffle"
            hint="Random when the draft starts; you can reshuffle before the first pick"
            defaultChecked={league.order_mode === "shuffle"}
          />
          <Radio
            name="order_mode"
            value="fixed"
            label="Set manually"
            hint="You enter the order slot by slot when the draft starts"
            defaultChecked={league.order_mode === "fixed"}
          />
        </fieldset>

        <Checkbox
          name="positions_enabled"
          label="Use positions"
          hint="Color-coded on the board, with an exact number of each per team"
          defaultChecked={league.positions_enabled}
        />
        <ComingSoon
          label="Auto-draft"
          hint="When a captain's time runs out, draft the top available player from their queue. Seasons can turn it off."
        />
        <div className="flex justify-end border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
