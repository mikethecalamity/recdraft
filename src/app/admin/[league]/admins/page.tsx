import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input, Page } from "@/components/ui";
import { requireLeagueAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminRole } from "@/lib/types";
import { inviteAdmin } from "./actions";
import { AdminRowControls, InviteRowControls } from "./admin-controls";

export default function AdminsPage({ params }: PageProps<"/admin/[league]/admins">) {
  return (
    <Suspense fallback={<Page title="Admins">Loading…</Page>}>
      <Admins params={params} />
    </Suspense>
  );
}

async function Admins({ params }: { params: PageProps<"/admin/[league]/admins">["params"] }) {
  const { league: slug } = await params;
  const { league, supabase, user, role } = await requireLeagueAdmin(slug);
  const isOwner = role === "owner";

  const [{ data: rows }, { data: invites }] = await Promise.all([
    supabase
      .from("league_admins")
      .select("user_id, role")
      .eq("league_id", league.id)
      .returns<{ user_id: string; role: AdminRole }[]>(),
    supabase
      .from("league_invites")
      .select("email, created_at")
      .eq("league_id", league.id)
      .order("created_at")
      .returns<{ email: string; created_at: string }[]>(),
  ]);

  // Emails live in Supabase Auth, which only the server key can read
  const db = createAdminClient();
  const admins = await Promise.all(
    (rows ?? []).map(async (r) => {
      const { data } = await db.auth.admin.getUserById(r.user_id);
      return { ...r, email: data.user?.email ?? "(unknown)" };
    }),
  );
  const owners = admins.filter((a) => a.role === "owner").length;
  admins.sort((a, b) => (a.role === b.role ? a.email.localeCompare(b.email) : a.role === "owner" ? -1 : 1));

  return (
    <Page title="Admins" back={{ href: `/admin/${league.slug}`, label: league.name }}>
      <p className="-mt-2 text-sm text-neutral-500">
        Admins can change settings, manage players and seasons, and run drafts. Owners can also add and remove admins.
      </p>

      <Card>
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {admins.map((a) => (
            <li key={a.user_id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {a.email}
                  {a.user_id === user.id && <span className="text-neutral-500"> (you)</span>}
                </span>
                <span
                  className={`text-xs font-semibold uppercase tracking-wide ${a.role === "owner" ? "text-amber-600 dark:text-amber-400" : "text-neutral-500"}`}
                >
                  {a.role}
                </span>
              </span>
              {isOwner && (
                <AdminRowControls slug={league.slug} userId={a.user_id} name={a.email} role={a.role} isYou={a.user_id === user.id} lastOwner={a.role === "owner" && owners === 1} />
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
        <Card title="Invite an admin">
          <ActionForm action={inviteAdmin.bind(null, league.slug)}>
            <Field label="Email" hint="They'll get an email with a login link. You can make them an owner once they've joined.">
              <Input name="email" type="email" autoComplete="off" required />
            </Field>
            <div className="flex justify-end">
              <SubmitButton>Send invite</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      )}
    </Page>
  );
}
