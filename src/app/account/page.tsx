import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input, Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { changeEmail, saveAccountName, setPassword } from "./actions";
import { recentEmailLinkLogin } from "@/lib/recent-login";
import { deleteAccountStatus } from "@/lib/account-deletion";
import { DeleteAccount } from "./delete-account";
import { signOut } from "../admin/actions";
import { accountFullName, accountName } from "@/lib/account-name";
import { createClient } from "@/lib/supabase/server";
import { PasswordInput } from "@/components/password-input";
import { captainAccount } from "@/lib/captain-account";

export const metadata = { title: "Account" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <Suspense
      fallback={
        <Page title="Account">
          <p className="text-neutral-500">Loading…</p>
        </Page>
      }
    >
      <AccountFor searchParams={searchParams} />
    </Suspense>
  );
}

/** Captains (signed in by their link, no password) get a plain "who you're logged in as"; admins the full page */
async function AccountFor({ searchParams }: { searchParams: PageProps<"/account">["searchParams"] }) {
  const user = await requireUser();
  const captain = await captainAccount(user);
  if (captain) {
    return (
      <Page title="Account" back={captain.boards[0] ? { href: captain.boards[0].href, label: "Draft board" } : undefined}>
        <Card title="You're logged in as">
          <div className="space-y-1">
            <p className="text-lg font-semibold">{captain.name}</p>
            <p className="text-sm text-neutral-500">{captain.email ?? "No email on file"}</p>
          </div>
          <p className="text-sm text-neutral-500">
            You&apos;re signed in through your captain link, so there&apos;s no password to manage. To change your name or contact info, ask
            your league admin.
          </p>
          {captain.boards.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium">Captain of</p>
              <ul className="space-y-1 text-sm">
                {captain.boards.map((b) => (
                  <li key={b.href}>
                    <a href={b.href} className="text-emerald-700 hover:underline dark:text-emerald-400">
                      {b.label} →
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <form action={signOut}>
          <button
            type="submit"
            className="w-full rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 sm:w-auto dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            Sign out
          </button>
        </form>
      </Page>
    );
  }
  return (
    <Page title="Account" back={{ href: "/admin", label: "Your leagues" }}>
      <Account searchParams={searchParams} />
    </Page>
  );
}

async function Account({ searchParams }: { searchParams: PageProps<"/account">["searchParams"] }) {
  const user = await requireUser();
  const { reset, welcome, name: askName, email } = await searchParams;
  // Just in from an email link (invite, reset, login link): no current password needed
  const skipCurrent = await recentEmailLinkLogin();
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
      {email === "changed" && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          Email confirmed. If a confirmation also went to your old address, click that link too to finish the change.
        </p>
      )}
      <Card title="Email">
        <p>{user.email}</p>
        {user.new_email && (
          <p className="text-sm text-amber-700 dark:text-amber-400">Waiting for you to confirm {user.new_email}. Check that inbox.</p>
        )}
        <ActionForm action={changeEmail} resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New email">
              <Input name="email" type="email" autoComplete="email" autoCapitalize="none" required />
            </Field>
            {!skipCurrent && (
              <Field label="Current password">
                <PasswordInput name="current" autoComplete="current-password" required />
              </Field>
            )}
          </div>
          <div className="flex justify-end">
            <SubmitButton>Change email</SubmitButton>
          </div>
        </ActionForm>
      </Card>
      <Card title="Password">
        <p className="-mt-2 text-sm text-neutral-500">
          {skipCurrent
            ? "Set a password to log in without waiting for an email link. If you already have one, this changes it."
            : "Enter your current password, then your new one twice."}
        </p>
        <ActionForm action={setPassword} resetOnSuccess>
          {league && <input type="hidden" name="league" value={league} />}
          {reset === "1" && <input type="hidden" name="reset" value="1" />}
          {!skipCurrent && (
            <Field label="Current password">
              <PasswordInput name="current" autoComplete="current-password" required />
            </Field>
          )}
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
      <DeleteAccount name={accountFullName(user) ?? user.email ?? ""} {...await deleteAccountStatus(user)} />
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
