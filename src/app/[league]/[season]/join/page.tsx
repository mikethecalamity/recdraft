import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Page } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { requestCaptainLink } from "./actions";

export const metadata = { title: "Join the draft · RecDraft" };

export default function JoinPage({ params }: PageProps<"/[league]/[season]/join">) {
  return (
    <Suspense fallback={<Page title="Join the draft">Loading…</Page>}>
      <Join params={params} />
    </Suspense>
  );
}

async function Join({ params }: { params: PageProps<"/[league]/[season]/join">["params"] }) {
  const { league: leagueSlug, season: seasonSlug } = await params;
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("id, name").eq("slug", leagueSlug).maybeSingle<{ id: string; name: string }>();
  if (!league) notFound();
  const { data: season } = await supabase
    .from("seasons")
    .select("name")
    .eq("league_id", league.id)
    .eq("slug", seasonSlug)
    .maybeSingle<{ name: string }>();
  if (!season) notFound();
  const user = await getUser();
  const board = `/${leagueSlug}/${seasonSlug}`;

  return (
    <Page title="Join the draft" back={{ href: board, label: `${league.name} · ${season.name}` }}>
      <p className="-mt-2 text-neutral-600 dark:text-neutral-300">
        Captains: enter the email your league has for you. We&apos;ll send a login link that lets you draft from your phone.
      </p>
      {user && (
        <p className="rounded-lg bg-neutral-100 px-3 py-2 text-sm dark:bg-neutral-900">
          You&apos;re logged in as {user.email}.{" "}
          <Link href={board} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Go to the draft board
          </Link>
          . If you&apos;re a captain with a different email, request a link below.
        </p>
      )}
      <ActionForm action={requestCaptainLink.bind(null, leagueSlug, seasonSlug)}>
        <Field label="Your email">
          <Input name="email" type="email" required autoComplete="email" autoCapitalize="none" inputMode="email" />
        </Field>
        <SubmitButton>Email me a login link</SubmitButton>
      </ActionForm>
      <p className="text-sm text-neutral-500">
        Not a captain? You don&apos;t need to log in. Anyone can{" "}
        <Link href={board} className="underline">
          watch the board
        </Link>
        .
      </p>
    </Page>
  );
}
