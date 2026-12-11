import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Page } from "@/components/ui";
import { signUp } from "../actions";
import { PasswordInput } from "@/components/password-input";

export default function SignupPage() {
  return (
    <Page title="Create an admin account" back={{ href: "/admin/login", label: "Log in" }}>
      <p className="text-sm text-neutral-500">
        Admins run leagues: settings, players, seasons and the live draft. Captains don&apos;t need an account; they get a magic link.
      </p>
      <ActionForm action={signUp}>
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <PasswordInput name="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <SubmitButton>Create account</SubmitButton>
      </ActionForm>
      <p className="text-sm text-neutral-500">
        Already have one?{" "}
        <Link href="/admin/login" className="text-emerald-700 underline dark:text-emerald-400">
          Log in
        </Link>
      </p>
    </Page>
  );
}
