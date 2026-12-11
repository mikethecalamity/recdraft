import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { setPassword } from "./actions";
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
  const { reset, welcome } = await searchParams;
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
    </>
  );
}
