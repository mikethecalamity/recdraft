import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { setPassword } from "./actions";
import { PasswordInput } from "@/components/password-input";

export const metadata = { title: "Account · RecDraft" };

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
  const { reset } = await searchParams;
  return (
    <>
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
        <ActionForm action={setPassword}>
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
