import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Page } from "@/components/ui";
import { sendLoginLink, signIn } from "../actions";

export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <Page title="Admin login" back={{ href: "/", label: "Home" }}>
      <Suspense>
        <LinkError searchParams={searchParams} />
      </Suspense>
      <ActionForm action={signIn}>
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <SubmitButton>Log in</SubmitButton>
          <Link href="/admin/forgot" className="text-sm text-emerald-700 hover:underline dark:text-emerald-400">
            Forgot password?
          </Link>
        </div>
      </ActionForm>
      <details className="text-sm">
        <summary className="cursor-pointer text-emerald-700 dark:text-emerald-400">Email me a login link instead</summary>
        <ActionForm action={sendLoginLink} className="mt-3 space-y-3">
          <Field label="Email">
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <SubmitButton variant="secondary">Send login link</SubmitButton>
        </ActionForm>
      </details>
      <p className="text-sm text-neutral-500">
        New league?{" "}
        <Link href="/admin/signup" className="text-emerald-700 underline dark:text-emerald-400">
          Create an admin account
        </Link>
      </p>
    </Page>
  );
}

async function LinkError({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const { error } = await searchParams;
  if (error !== "link") return null;
  return (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      That link has expired or was already used. Log in, or ask for a new one.
    </p>
  );
}
