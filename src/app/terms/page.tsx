import Link from "next/link";
import { LegalSection } from "@/components/legal";
import { Page } from "@/components/ui";

export const metadata = { title: "Terms · RecDraft" };

export default function TermsPage() {
  return (
    <Page title="Terms of use">
      <div className="space-y-6 text-neutral-700 dark:text-neutral-300">
        <p className="text-sm text-neutral-500">Last updated December 2026</p>
        <p>These terms cover your use of RecDraft. By using the site you agree to them. If you don&apos;t agree, please don&apos;t use RecDraft.</p>

        <LegalSection title="Using RecDraft">
          <p>
            RecDraft helps rec leagues run drafts: leagues, seasons, players, captains and draft boards. You can follow public draft boards
            without an account. Running a league, or drafting as a captain, needs an account or a login link.
          </p>
          <p>Keep your login to yourself, and let us know if you think someone else is using your account.</p>
        </LegalSection>

        <LegalSection title="Your league's information">
          <p>
            League admins add the people in their league, including names, photos and contact details. If you add someone&apos;s information,
            you&apos;re responsible for having their permission, and for keeping it accurate. Draft boards are public unless a league&apos;s
            settings say otherwise, so don&apos;t put anything on a board that shouldn&apos;t be public.
          </p>
          <p>
            Your league&apos;s information stays yours. We only use it to run RecDraft for you, as described in our{" "}
            <Link href="/privacy" className="text-emerald-700 hover:underline dark:text-emerald-400">
              Privacy Policy
            </Link>
            .
          </p>
        </LegalSection>

        <LegalSection title="Please don't">
          <ul className="list-disc space-y-1 pl-5">
            <li>Use RecDraft for anything illegal, or to harass or harm anyone</li>
            <li>Add people&apos;s information or photos without the right to</li>
            <li>Try to get into leagues, accounts or data that aren&apos;t yours</li>
            <li>Overload, scrape or attack the site</li>
          </ul>
          <p>We may suspend accounts or leagues that break these rules.</p>
        </LegalSection>

        <LegalSection title="No guarantees">
          <p>
            RecDraft is provided as it is. We work to keep it running and your data safe, but we can&apos;t promise it will always be
            available or free of mistakes. Keep your own copy of anything important (for example, with the season export). To the extent
            the law allows, we aren&apos;t responsible for losses that come from using the site.
          </p>
        </LegalSection>

        <LegalSection title="Changes">
          <p>
            We may update these terms as RecDraft grows. If the changes are significant, we&apos;ll let league admins know. Using the site after a
            change means you accept the new terms.
          </p>
        </LegalSection>

        <LegalSection title="Questions">
          <p>
            <Link href="/contact" className="text-emerald-700 hover:underline dark:text-emerald-400">
              Contact us
            </Link>{" "}
            any time.
          </p>
        </LegalSection>
      </div>
    </Page>
  );
}
