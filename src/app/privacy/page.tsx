import Link from "next/link";
import { LegalSection } from "@/components/legal";
import { Page } from "@/components/ui";

export const metadata = { title: "Privacy · RecDraft" };

export default function PrivacyPage() {
  return (
    <Page title="Privacy policy">
      <div className="space-y-6 text-neutral-700 dark:text-neutral-300">
        <p className="text-sm text-neutral-500">Last updated December 2026</p>
        <p>This explains what RecDraft stores, who can see it, and how to get it changed or removed.</p>

        <LegalSection title="What we store">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <span className="font-medium">Accounts:</span> your email address, and a password if you set one
            </li>
            <li>
              <span className="font-medium">League information</span> that admins add: player names, photos, phone numbers and emails, any
              extra fields the league tracks, and draft results across seasons
            </li>
            <li>
              <span className="font-medium">Messages</span> you send through the contact form
            </li>
            <li>
              <span className="font-medium">Basic technical information</span> needed to run the site, such as login cookies, and a scrambled
              version of your IP address to stop contact-form spam
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Who can see what">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <span className="font-medium">Anyone</span> can see a league&apos;s public draft boards: player names, photos, positions, teams
              and draft history.
            </li>
            <li>
              <span className="font-medium">Phone numbers and emails</span> are never public. Only that league&apos;s admins and captains can
              see them.
            </li>
            <li>
              <span className="font-medium">The people who run RecDraft</span> can see any league&apos;s information to help with problems.
              When they open a league that isn&apos;t theirs, it&apos;s logged.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="What we don't do">
          <p>We don&apos;t sell your information, and we don&apos;t show ads.</p>
        </LegalSection>

        <LegalSection title="Services we use">
          <p>
            RecDraft stores its data and photos with Supabase, our database and login provider. Login emails are sent through an email
            service. They only process data to run RecDraft for us.
          </p>
        </LegalSection>

        <LegalSection title="Changing or removing information">
          <p>
            League admins can edit or remove players, photos and contact details at any time. If you&apos;re in a league and want your
            information changed or removed, ask that league&apos;s admins, or{" "}
            <Link href="/contact?topic=privacy" className="text-emerald-700 hover:underline dark:text-emerald-400">
              send us a privacy request
            </Link>{" "}
            and we&apos;ll help.
          </p>
        </LegalSection>

        <LegalSection title="Changes">
          <p>If we change how we handle information, we&apos;ll update this page and tell league admins about significant changes.</p>
        </LegalSection>
      </div>
    </Page>
  );
}
