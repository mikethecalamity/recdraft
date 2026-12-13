import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input, Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { saveAccountName, setPassword } from "./actions";
import { deleteAccountStatus } from "@/lib/account-deletion";
import { DeleteAccount } from "./delete-account";
import { signOut } from "../admin/actions";
import { accountFullName, accountName } from "@/lib/account-name";
import { createClient } from "@/lib/supabase/server";
import { PasswordInput } from "@/components/password-input";

export const metadata = { title: "Account" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <Page title="Account" back={{ href: "/admin", label: "Your leagues" }}>
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <Account searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Account({ searchParams }: { searchParams: PageProps<"/account">["searchParams"] }) {
  const user = await requireUser();
  const { reset, welcome, name: askName } = await searchParams;
  const saved = accountName(user);
  // No name yet: suggest the player they're linked to in one of their leagues
  const suggested = saved ?? (await linkedPlayerName(user.id));
  const mustName = !saved && askName === "1";
  const league = typeof welcome === "string" && /^[a-z0-9-]+$/.test(welcome) ? welcome : null;
  return (
    <>
      {league && (
        // Just accepted an admin invite
        <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          <p className="font-semibold">Welcome to RecDraft!</p>
          <p>
            You&apos;re signed in as <span className="font-medium">{user.email}</span>. Set a password below so you can log in again later
            without waiting for an email.
          </p>
          {/* "admin": approved to start a league (no league yet) */}
          <a
            href={league === "admin" ? "/admin" : `/${league}/admin`}
            className="inline-block font-medium text-emerald-700 underline dark:text-emerald-300"
          >
            {league === "admin" ? "Create your league →" : "Go to your league →"}
          </a>
        </div>
      )}
      {reset === "1" && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          You&apos;re logged in. Choose a new password below.
        </p>
      )}
      {mustName && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          Add your first and last name to keep going. Other admins see it on the Activity and Admins pages.
        </p>
      )}
      <Card title="Your name">
        <ActionForm action={saveAccountName}>
          {mustName && <input type="hidden" name="then" value="admin" />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name">
              <Input name="first_name" autoComplete="given-name" required maxLength={60} defaultValue={suggested?.first ?? ""} />
            </Field>
            <Field label="Last name">
              <Input name="last_name" autoComplete="family-name" required maxLength={60} defaultValue={suggested?.last ?? ""} />
            </Field>
          </div>
          <div className="flex justify-end">
            <SubmitButton>Save name</SubmitButton>
          </div>
        </ActionForm>
      </Card>
      <Card title="Email">
        <p>{user.email}</p>
      </Card>
      <Card title="Password">
        <p className="-mt-2 text-sm text-neutral-500">
          Set a password to log in without waiting for an email link. If you already have one, this changes it.
        </p>
        <ActionForm action={setPassword} resetOnSuccess>
          {league && <input type="hidden" name="league" value={league} />}
          {reset === "1" && <input type="hidden" name="reset" value="1" />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New password" hint="At least 8 characters.">
              <PasswordInput name="password" autoComplete="new-password" required minLength={8} />
            </Field>
            <Field label="Type it again">
              <PasswordInput name="confirm" autoComplete="new-password" required minLength={8} />
            </Field>
          </div>
          <div className="flex justify-end">
            <SubmitButton>Save password</SubmitButton>
          </div>
        </ActionForm>
      </Card>
      <form action={signOut}>
        <button
          type="submit"
          className="w-full rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 sm:w-auto dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          Sign out
        </button>
      </form>
      <Card title="Delete account">
        <DeleteAccount name={accountFullName(user) ?? user.email ?? ""} {...await deleteAccountStatus(user)} />
      </Card>
    </>
  );
}

/** The player this login is linked to ("Also a player") in any of their leagues, if any. */
async function linkedPlayerName(userId: string): Promise<{ first: string; last: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("league_admins")
    .select("players(first_name, last_name)")
    .eq("user_id", userId)
    .not("player_id", "is", null)
    .limit(1)
    .maybeSingle<{ players: { first_name: string; last_name: string } | null }>();
  return data?.players ? { first: data.players.first_name, last: data.players.last_name } : null;
}
