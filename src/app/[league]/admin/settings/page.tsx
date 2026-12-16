import { TRADE_APPROVAL_OPTIONS, tradeApprovalOf } from "@/lib/trade-approval";
import type { Metadata } from "next";
import { Segmented } from "@/components/segmented";
import { Stepper } from "@/components/stepper";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { AutoSaveForm } from "@/components/form";
import { Card, ComingSoon, Field, Input, Page, Switch } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import type { CustomField, League, Position } from "@/lib/types";
import { saveContactSettings, saveLeagueSettings, savePrivacySettings } from "../actions";
import { captainsSee, contactRules } from "@/lib/contact-rules";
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
      <ContactSettings league={league} />
      <PrivacySettings league={league} />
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

/** What contact info players need to be checked in, and captains before the draft starts */
function ContactSettings({ league }: { league: League }) {
  const r = contactRules(league);
  return (
    <Card title="Contact info">
      <AutoSaveForm action={saveContactSettings.bind(null, league.slug)} className="space-y-5">
        <div className="space-y-3">
          <p className="text-sm font-medium">Players need, to be checked into a season</p>
          <Switch name="require_player_phone" label="A phone number" defaultChecked={r.playerPhone} />
          <Switch name="require_player_email" label="An email" defaultChecked={r.playerEmail} />
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium">Captains need, before the draft starts</p>
          <Switch
            name="require_captain_phone"
            label="A phone number"
            hint="Captains get their login link by text."
            defaultChecked={r.captainPhone}
          />
          <Switch name="require_captain_email" label="An email" hint="Or by email." defaultChecked={r.captainEmail} />
        </div>
        <p className="text-xs text-neutral-500">
          Anyone can be added to the Players list without these. With both off for captains, share their login link with Copy link.
        </p>
        <Segmented
          name="captains_see_contact"
          label="Captains see"
          defaultValue={captainsSee(league)}
          options={[
            { value: "phone", label: "Phone #", hint: "Captains see phone numbers, not emails." },
            { value: "email", label: "Email", hint: "Captains see emails, not phone numbers." },
            { value: "both", label: "Both", hint: "Captains see phone numbers and emails." },
          ]}
        />
      </AutoSaveForm>
    </Card>
  );
}

function PrivacySettings({ league }: { league: League }) {
  return (
    <Card title="Privacy">
      <AutoSaveForm action={savePrivacySettings.bind(null, league.slug)} className="space-y-5">
        <ComingSoon
          label="Youth mode"
          hint="For leagues with kids: turns on the safest choices below and locks them. Applies to every season and can't be changed per season."
        />
        <Switch
          name="show_photos"
          label="Show player photos on draft boards"
          hint="Off shows initials instead, on public boards and in drafts. Photos stay on file and on admin pages."
          defaultChecked={league.show_photos !== false}
        />
        <Switch
          name="public_last_names"
          label="Show last names on the public draft board"
          hint="Off shows first names and last initials (Bob R.) to anyone who isn't a league admin or captain."
          defaultChecked={league.public_last_names !== false}
        />
        <Segmented
          name="captains_see_all_contacts"
          label="Contact info for captains"
          defaultValue={league.captains_see_all_contacts === false ? "team" : "all"}
          options={[
            {
              value: "all",
              label: "All players",
              hint: "Once a season is locked, captains can tap anyone on the draft board to see their phone and email.",
            },
            {
              value: "team",
              label: "Their team only",
              hint: "Once a season is locked, captains see phone numbers and emails for their own team only.",
            },
          ]}
        />
      </AutoSaveForm>
    </Card>
  );
}

function LeagueSettings({ league }: { league: League }) {
  return (
    <Card title="League settings">
      <AutoSaveForm action={saveLeagueSettings.bind(null, league.slug)} className="space-y-5">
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
        <Segmented
          name="name_sort"
          label="Default sort"
          defaultValue={league.name_sort === "last" ? "last" : "first"}
          options={[
            {
              value: "first",
              label: "First name",
              hint: "Players are listed by first name everywhere: boards, rosters, analytics and the roster image.",
            },
            {
              value: "last",
              label: "Last name",
              hint: "Players are listed by last name everywhere: boards, rosters, analytics and the roster image.",
            },
          ]}
        />
        <Field label="Teams" hint="How many captains, one team each">
          <Stepper name="team_count" label="Teams" min={2} max={64} defaultValue={league.team_count} />
        </Field>
        <Field label="Rounds" hint="Also the number of players per team">
          <Stepper name="rounds" label="Rounds" min={1} max={30} defaultValue={league.rounds} />
        </Field>

        <Segmented
          name="format"
          label="Draft format"
          defaultValue={league.format}
          options={[
            {
              value: "snake",
              label: "Snake",
              hint: "The order reverses every round: the team that picks last in round 1 picks first in round 2, so early and late picks even out.",
            },
            { value: "linear", label: "Linear", hint: "Same order every round: the team with the first pick picks first in every round." },
          ]}
        />

        <Switch
          name="reverse_final_round"
          label="Reverse the final round"
          hint="So the team with the #1 overall pick doesn't also get the best pick of the last round"
          defaultChecked={league.reverse_final_round}
        />
        <Switch
          name="captain_on_team"
          label="Captains play on their own team"
          hint="The captain fills one roster spot, in a round you choose per season. Turn off if captains only coach."
          defaultChecked={league.captain_on_team}
        />

        <Segmented
          name="count_mode"
          label="Players per season"
          defaultValue={league.count_mode}
          options={[
            {
              value: "exact",
              label: "Exactly enough",
              hint: `Teams × rounds = ${league.team_count * league.rounds} players, including captains. Everyone checked in gets drafted.`,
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
          defaultValue={league.order_mode}
          options={[
            {
              value: "shuffle",
              label: "Random",
              hint: "RecDraft picks a random order when the draft starts. You can reshuffle until the first pick.",
            },
            { value: "fixed", label: "Fixed", hint: "You choose the order team by team when you start the draft." },
          ]}
        />

        <Segmented name="trade_approval" label="Trade approval" defaultValue={tradeApprovalOf(league)} options={TRADE_APPROVAL_OPTIONS} />

        <Switch
          name="positions_enabled"
          label="Use positions"
          hint="Color-coded on the board, with an exact number of each per team"
          defaultChecked={league.positions_enabled}
        />
        <ComingSoon
          label="Auto-draft"
          hint="When a captain's time runs out, draft the top available player from their queue. Seasons can turn it off."
        />
      </AutoSaveForm>
    </Card>
  );
}
