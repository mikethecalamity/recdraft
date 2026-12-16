import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { LegalSection } from "@/components/legal";
import { Page } from "@/components/ui";
import { LEGAL, operatorName } from "@/lib/legal";

export const metadata = {
  title: "Privacy Policy",
  ...pageMeta("/privacy", "What RecDraft collects, how it's used, and how players' contact info stays private."),
};

const link = "text-emerald-700 hover:underline dark:text-emerald-400";

export default function PrivacyPage() {
  return (
    <Page title="Privacy Policy">
      <div className="space-y-6 text-neutral-700 dark:text-neutral-300">
        <p className="text-sm text-neutral-500">Last updated {LEGAL.updated}</p>
        <p>This explains what {operatorName()} stores, why, who can see it, how long we keep it, and how to get it changed or removed.</p>

        <LegalSection title="Who's responsible for what">
          <p>
            Each league&apos;s admins decide what goes into their league and are responsible for it. We store and process league information
            on their behalf, to run RecDraft. For your account, contact messages and how the site itself works, we&apos;re responsible.
          </p>
        </LegalSection>

        <LegalSection title="What we store">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <span className="font-medium">Accounts:</span> your email address, a password if you set one (stored scrambled, never in plain
              text), and settings like your light or dark theme
            </li>
            <li>
              <span className="font-medium">League information</span> that admins add: player names, photos, phone numbers and emails, any
              extra fields the league tracks, positions, teams, draft picks, trades and draft history across seasons
            </li>
            <li>
              <span className="font-medium">Activity in the app:</span> who made a pick or a trade, captains&apos; private draft lists and
              mock drafts, and when RecDraft staff open a league that isn&apos;t theirs
            </li>
            <li>
              <span className="font-medium">A league activity log:</span> when a league&apos;s draft boards are viewed, when captains and
              admins sign in, and actions like picks, trades and mock drafts. Each entry records the time, the IP address, a rough location
              worked out from that IP address (city and region), and the browser and device (type, model when the browser shares it,
              operating system and screen size). Board views are recorded at most once per visitor every half hour.
            </li>
            <li>
              <span className="font-medium">Messages</span> you send us through the contact or request-access forms
            </li>
            <li>
              <span className="font-medium">Technical information</span> needed to run and protect the site: login cookies, a scrambled
              version of your IP address to stop form spam (separate from the activity log above), and standard server logs (like IP
              address, browser and time) kept by our providers for security
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="How we use it">
          <ul className="list-disc space-y-1 pl-5">
            <li>To run RecDraft: show draft boards, let admins and captains do their jobs, and send login links and account emails</li>
            <li>To keep it secure, prevent abuse and fix problems</li>
            <li>To show league admins how their league is being used (the activity log)</li>
            <li>To answer your messages and requests</li>
            <li>To meet legal obligations</li>
          </ul>
          <p>
            We don&apos;t sell or rent your information, share it for advertising, show ads, or use it to build profiles. We don&apos;t send
            marketing emails.
          </p>
        </LegalSection>

        <LegalSection title="Who can see what">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <span className="font-medium">Anyone</span> can see a public season&apos;s draft board: player names, photos, positions, teams
              and draft history. Private seasons are only visible to that league&apos;s admins.
            </li>
            <li>
              <span className="font-medium">Phone numbers and emails</span> are never public. Only that league&apos;s admins and captains
              can see them.
            </li>
            <li>
              <span className="font-medium">League admins</span> can see their league&apos;s activity log (including IP addresses, rough
              locations and devices) and the mock drafts their captains make.
            </li>
            <li>
              <span className="font-medium">RecDraft staff</span> can see any league&apos;s information when needed to help or keep the site
              safe. When they open a league that isn&apos;t theirs, it&apos;s logged.
            </li>
            <li>
              <span className="font-medium">If the law requires it</span> (for example a valid court order), or to protect someone&apos;s
              safety, we may share information with authorities.
            </li>
            <li>
              <span className="font-medium">If RecDraft is sold or merged,</span> information may move to the new owner, who must follow
              this policy.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Text messages">
          <p>
            Leagues can send players text messages through RecDraft, like a captain&apos;s login link for the draft. Phone numbers are added
            by league admins with the player&apos;s permission and are used only for that league&apos;s draft messages. See{" "}
            <Link href="/sms" className={link}>
              how text messages work
            </Link>
            .
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>We don&apos;t send marketing texts.</li>
            <li className="font-medium">
              We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes.
            </li>
            <li>
              We don&apos;t sell, rent or share phone numbers or text opt-in information with anyone for their own marketing or promotions.
              Text messaging originator opt-in data and consent are never shared with third parties, except the providers that deliver the
              messages for us.
            </li>
            <li>Reply STOP to any text to stop getting them, or HELP for help. Message and data rates may apply.</li>
          </ul>
        </LegalSection>

        <LegalSection title="Services we use">
          <p>
            We use a few providers who process data only to run RecDraft for us: Supabase (database, logins and photo storage), Resend
            (sending email), Twilio (sending text messages) and our web host (Vercel). Data is stored in the United States. If you use
            RecDraft from outside the US, your information is processed there.
          </p>
        </LegalSection>

        <LegalSection title="Cookies">
          <p>
            We only use cookies needed for logging in, plus one that remembers your screen size for the activity log above, and your
            browser&apos;s storage for things like your theme. No advertising or tracking cookies, and no cross-site tracking.
          </p>
        </LegalSection>

        <LegalSection title="How long we keep it">
          <ul className="list-disc space-y-1 pl-5">
            <li>League information stays as long as the league keeps it. When an admin deletes something, it&apos;s removed.</li>
            <li>Accounts stay until you ask us to delete them, or until we close an inactive or rule-breaking account.</li>
            <li>Contact messages are kept as long as needed to deal with them.</li>
            <li>Activity log entries are deleted after 90 days.</li>
            <li>Deleted information can stay in our providers&apos; backups and logs for a limited time before it&apos;s cleared.</li>
          </ul>
        </LegalSection>

        <LegalSection title="Security">
          <p>
            Everything is sent over an encrypted connection, passwords are stored scrambled, and access is limited by role (for example,
            only admins and captains see contact details). No system is perfectly secure, though. If a breach affects your information,
            we&apos;ll tell you as the law requires.
          </p>
        </LegalSection>

        <LegalSection title="Children">
          <p>
            RecDraft isn&apos;t meant for children to use on their own. Accounts are for adults, and captains must be at least 13. Leagues
            with players under 18 must have a parent or guardian&apos;s permission before adding them. If we learn a child under 13&apos;s
            information was added without that permission,{" "}
            <Link href="/contact?topic=privacy" className={link}>
              tell us
            </Link>{" "}
            and we&apos;ll remove it.
          </p>
        </LegalSection>

        <LegalSection title="Your choices and rights">
          <p>
            You can ask to see, correct, export or delete your information. If you&apos;re in a league, start with that league&apos;s
            admins: they can edit or remove players, photos and contact details at any time. You can also{" "}
            <Link href="/contact?topic=privacy" className={link}>
              send us a privacy request
            </Link>
            {LEGAL.noticeEmail ? ` or email ${LEGAL.noticeEmail}` : ""}, and we&apos;ll help, usually within 30 days. We may need to confirm
            it&apos;s really you first. Depending on where you live (for example California or the EU), you may have more rights under local
            law, and we&apos;ll honor them. We won&apos;t treat you differently for using them.
          </p>
        </LegalSection>

        <LegalSection title="Changes">
          <p>
            If we change how we handle information, we&apos;ll update this page and its date, and tell league admins about significant
            changes before they take effect.
          </p>
        </LegalSection>
      </div>
    </Page>
  );
}
