import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Checkbox, Field, Input, Page, Radio, Select } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import type { CustomField, League, Position } from "@/lib/types";
import { saveCustomField, saveLeagueSettings, savePosition } from "./actions";

export default function LeagueAdminPage({ params }: PageProps<"/admin/[league]">) {
  return (
    <Suspense fallback={<Page title="League settings">Loading…</Page>}>
      <LeagueAdmin params={params} />
    </Suspense>
  );
}

async function LeagueAdmin({ params }: { params: PageProps<"/admin/[league]">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase } = await requireLeagueAdmin(slug);
  const [{ data: positions }, { data: fields }] = await Promise.all([
    supabase.from("positions").select("*").eq("league_id", league.id).order("sort_order").returns<Position[]>(),
    supabase.from("custom_fields").select("*").eq("league_id", league.id).order("sort_order").returns<CustomField[]>(),
  ]);

  return (
    <Page title={league.name} back={{ href: "/admin", label: "Your leagues" }}>
      <p className="text-sm text-neutral-500">
        These are the league&apos;s defaults. Each new season starts with them and can change them for that season.
      </p>
      <nav className="grid grid-cols-2 gap-2 text-sm">
        <span className="rounded-lg border border-dashed border-neutral-300 p-3 text-neutral-400 dark:border-neutral-700">
          Players (next)
        </span>
        <span className="rounded-lg border border-dashed border-neutral-300 p-3 text-neutral-400 dark:border-neutral-700">
          Seasons (next)
        </span>
      </nav>
      <DraftSettings league={league} />
      {league.positions_enabled && <Positions league={league} positions={positions ?? []} />}
      <CustomFields slug={league.slug} fields={fields ?? []} />
    </Page>
  );
}

function DraftSettings({ league }: { league: League }) {
  return (
    <Card title="Draft settings">
      <ActionForm action={saveLeagueSettings.bind(null, league.slug)} className="space-y-5">
        <Field label="League name">
          <Input name="name" defaultValue={league.name} required />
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
            hint="Teams × rounds, including captains"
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
        <SubmitButton>Save settings</SubmitButton>
      </ActionForm>
    </Card>
  );
}

function Positions({ league, positions }: { league: League; positions: Position[] }) {
  const total = positions.reduce((sum, p) => sum + p.roster_count, 0);
  const action = savePosition.bind(null, league.slug);
  return (
    <Card title="Positions">
      <p className={`text-sm ${total === league.rounds ? "text-neutral-500" : "text-amber-600 dark:text-amber-400"}`}>
        Each team gets exactly this many of each position. Total: {total} of {league.rounds} roster spots
        {total !== league.rounds && " (these need to add up before a season can start)"}.
      </p>

      <ul className="space-y-3">
        {positions.map((p) => (
          <li key={p.id}>
            <ActionForm action={action} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={p.id} />
              <PositionInputs position={p} />
              <SubmitButton variant="secondary">Save</SubmitButton>
              <SubmitButton variant="danger" name="intent" value="delete">
                Remove
              </SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>

      <ActionForm action={action} className="flex flex-wrap items-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <PositionInputs />
        <SubmitButton>Add position</SubmitButton>
      </ActionForm>
    </Card>
  );
}

function PositionInputs({ position }: { position?: Position }) {
  return (
    <>
      <Field label="Color">
        <input
          type="color"
          name="color"
          defaultValue={position?.color ?? "#3b82f6"}
          aria-label="Color"
          className="h-10 w-12 cursor-pointer rounded-lg border border-neutral-300 dark:border-neutral-700"
        />
      </Field>
      <div className="min-w-32 flex-1">
        <Field label="Name">
          <Input name="name" defaultValue={position?.name} placeholder="Setter" required />
        </Field>
      </div>
      <Field label="Per team">
        <Input name="roster_count" type="number" min={0} defaultValue={position?.roster_count ?? 1} className="w-20" />
      </Field>
    </>
  );
}

function CustomFields({ slug, fields }: { slug: string; fields: CustomField[] }) {
  const action = saveCustomField.bind(null, slug);
  return (
    <Card title="Player info fields">
      <p className="text-sm text-neutral-500">
        Extra info for every player, shown on their card and usable as filters during the draft.
      </p>
      <ul className="space-y-3">
        {fields.map((f) => (
          <li key={f.id}>
            <ActionForm action={action} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={f.id} />
              <FieldInputs field={f} />
              <SubmitButton variant="secondary">Save</SubmitButton>
              <SubmitButton variant="danger" name="intent" value="delete">
                Remove
              </SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>
      <ActionForm action={action} className="flex flex-wrap items-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <FieldInputs />
        <SubmitButton>Add field</SubmitButton>
      </ActionForm>
    </Card>
  );
}

function FieldInputs({ field }: { field?: CustomField }) {
  return (
    <>
      <div className="min-w-32 flex-1">
        <Field label="Name">
          <Input name="name" defaultValue={field?.name} placeholder="Skill level" required />
        </Field>
      </div>
      <Field label="Type">
        <Select name="type" defaultValue={field?.type ?? "text"}>
          <option value="text">Short text</option>
          <option value="number">Number</option>
          <option value="choice">Choice list</option>
        </Select>
      </Field>
      <div className="w-full">
        <Field label="Choices" hint="Only for choice lists. Separate with commas, e.g. A, B, C">
          <Input name="options" defaultValue={field?.options.join(", ")} placeholder="Beginner, Intermediate, Advanced" />
        </Field>
      </div>
    </>
  );
}
