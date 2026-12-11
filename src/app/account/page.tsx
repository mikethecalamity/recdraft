import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input, Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { setPassword } from "./actions";

export const metadata = { title: "Account · RecDraft" };

export default function AccountPage() {
  return (
    <Page title="Account" back={{ href: "/admin", label: "Your leagues" }}>
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <Account />
      </Suspense>
    </Page>
  );
}

async function Account() {
  const user = await requireUser();
  return (
    <>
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
              <Input name="password" type="password" autoComplete="new-password" required minLength={8} />
            </Field>
            <Field label="Type it again">
              <Input name="confirm" type="password" autoComplete="new-password" required minLength={8} />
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
