import { allRows } from "@/lib/all-rows";
import { accountFullName } from "@/lib/account-name";
import type { Metadata } from "next";
import { nameColumns, nameSortOf } from "@/lib/name-sort";
import { leagueTitle } from "@/lib/titles";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input, Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminRole } from "@/lib/types";
import { inviteAdmin } from "./actions";
import { AdminRowControls, InviteRowControls } from "./admin-controls";
import { AdminPlayer } from "./my-player";

export async function generateMetadata({ params }: PageProps<"/[league]/admin/admins">): Promise<Metadata> {
  return leagueTitle(params, "Admins");
}

export default function AdminsPage({ params }: PageProps<"/[league]/admin/admins">) {
  return (
    <Suspense fallback={<Page title="Admins">Loading…</Page>}>
      <Admins params={params} />
    </Suspense>
  );
}

async function Admins({ params }: { params: PageProps<"/[league]/admin/admins">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase, user, role } = await requireLeagueAdmin(slug);
  const isOwner = role === "owner";

  const [{ data: rows }, { data: invites }, { data: players }] = await Promise.all([
    supabase
      .from("league_admins")
      .select("user_id, role, player_id")
      .eq("league_id", league.id)
      .returns<{ user_id: string; role: AdminRole; player_id: string | null }[]>(),
    supabase
      .from("league_invites")
      .select("email, created_at")
      .eq("league_id", league.id)
      .order("created_at")
      .returns<{ email: string; created_at: string }[]>(),
    allRows((from, to) =>
      supabase
        .from("players")
        .select("id, first_name, last_name")
        .eq("league_id", league.id)
        .order(nameColumns(nameSortOf(league))[0])
        .order(nameColumns(nameSortOf(league))[1])
        .order("id")
        .range(from, to)
        .returns<{ id: string; first_name: string; last_name: string }[]>(),
    ),
  ]);
  const playerList = (players ?? []).map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`.trim() }));
  const playerName = new Map(playerList.map((p) => [p.id, p.name]));

  // Emails live in Supabase Auth, which only the server key can read
  const db = createAdminClient();
  const admins = await Promise.all(
    (rows ?? []).map(async (r) => {
      const { data } = await db.auth.admin.getUserById(r.user_id);
      return { ...r, email: data.user?.email ?? "(unknown)", name: accountFullName(data.user) };
    }),
  );
  const owners = admins.filter((a) => a.role === "owner").length;
  admins.sort((a, b) => (a.role === b.role ? a.email.localeCompare(b.email) : a.role === "owner" ? -1 : 1));

  return (
    <Page title="Admins" back={{ href: `/${league.slug}/admin`, label: league.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        Admins can change settings, manage players and seasons, and run drafts. Owners can also add and remove admins. Anyone who also plays
        is linked under &ldquo;Also a player&rdquo; so they can captain with their login. RecDraft links them by itself when their login
        email matches a player&apos;s email.
      </p>

      <Card>
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {admins.map((a) => (
            <li key={a.user_id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {a.name ?? a.email}
                  {a.user_id === user.id && <span className="text-neutral-500"> (you)</span>}
                </span>
                {a.name && <span className="block truncate text-sm text-neutral-500">{a.email}</span>}
                <span
                  className={`text-xs font-semibold capitalize ${a.role === "owner" ? "text-amber-600 dark:text-amber-400" : "text-neutral-500"}`}
                >
                  {a.role}
                </span>
                {a.user_id === user.id || isOwner ? (
                  <AdminPlayer slug={league.slug} userId={a.user_id} playerId={a.player_id ?? ""} players={playerList} />
                ) : (
                  a.player_id && <span className="block text-sm text-neutral-500">Also a player: {playerName.get(a.player_id)}</span>
                )}
              </span>
              {isOwner && (
                <AdminRowControls
                  slug={league.slug}
                  userId={a.user_id}
                  name={a.email}
                  role={a.role}
                  isYou={a.user_id === user.id}
                  lastOwner={a.role === "owner" && owners === 1}
                />
              )}
            </li>
          ))}
        </ul>
      </Card>

      {(invites?.length ?? 0) > 0 && (
        <Card title="Invited">
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {invites!.map((i) => (
              <li key={i.email} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0">
                  <span className="block truncate">{i.email}</span>
                  <span className="text-xs text-neutral-500">Joins when they log in or sign up with this email</span>
                </span>
                {isOwner && <InviteRowControls slug={league.slug} email={i.email} />}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {isOwner && (
        <Card title="Add an admin or owner">
          <ActionForm action={inviteAdmin.bind(null, league.slug)} resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <Field
                label="Email"
                hint="Someone with a RecDraft account is added right away; anyone else gets an invite. Either way they're emailed a link."
              >
                <Input name="email" type="email" autoComplete="off" required />
              </Field>
              <Field label="Role">
                <select
                  name="role"
                  defaultValue="admin"
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
                >
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
              </Field>
            </div>
            <div className="flex justify-end">
              <SubmitButton>Add</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      )}
    </Page>
  );
}
