import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { LegalSection } from "@/components/legal";
import { Page } from "@/components/ui";
import { LEGAL, operatorName } from "@/lib/legal";

export const metadata = { title: "Terms of Service", ...pageMeta("/terms", "The terms for using RecDraft.") };

const link = "text-emerald-700 hover:underline dark:text-emerald-400";

export default function TermsPage() {
  return (
    <Page title="Terms of Service">
      <div className="space-y-6 text-neutral-700 dark:text-neutral-300">
        <p className="text-sm text-neutral-500">Last updated {LEGAL.updated}</p>
        <p>
          These terms are an agreement between you and {operatorName()} about your use of RecDraft. By using the site you agree to them and
          to our{" "}
          <Link href="/privacy" className={link}>
            Privacy Policy
          </Link>
          . If you don&apos;t agree, please don&apos;t use RecDraft.
        </p>

        <LegalSection title="What RecDraft is">
          <p>
            RecDraft is a tool that helps recreational leagues run player drafts: leagues, seasons, players, captains, draft boards and
            trades. RecDraft doesn&apos;t organize, run, supervise or insure any league, team, game or event. Leagues are run by their own
            admins, who are responsible for them.
          </p>
          <p>
            RecDraft is in <span className="font-medium">beta</span>. Features may change, break or be removed, and we may limit who can
            create leagues. Please keep your own copy of anything important (for example, with the season export).
          </p>
        </LegalSection>

        <LegalSection title="Accounts">
          <ul className="list-disc space-y-1 pl-5">
            <li>You must be at least 18 to create an account or run a league. Captains must be at least 13.</li>
            <li>Give accurate information, keep your login to yourself, and tell us if you think someone else is using your account.</li>
            <li>You&apos;re responsible for what happens under your account.</li>
            <li>
              You can stop using RecDraft at any time. To delete your account,{" "}
              <Link href="/contact?topic=privacy" className={link}>
                contact us
              </Link>
              .
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="League admins' responsibilities">
          <p>
            If you run a league on RecDraft, you&apos;re responsible for your league and for the information you add. In particular, you:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Have the right to add each person&apos;s information (names, photos, phone numbers, emails and other details), and have told
              them it will be used for your league&apos;s draft, including on a public draft board unless your season is private
            </li>
            <li>
              Have permission from a parent or guardian before adding anyone under 18, and don&apos;t add anyone under 13 without it.
              Don&apos;t add sensitive information (health, financial or government ID details) in any field
            </li>
            <li>
              Only add phone numbers and emails of people who have agreed to hear from your league about its draft, and only contact them
              (by email, text or otherwise, including the messages and links RecDraft sends for you) about league business
            </li>
            <li>Keep information accurate, and fix or remove it when someone asks</li>
            <li>
              Handle your league&apos;s rules, disputes, fees, refunds and conduct yourselves. RecDraft isn&apos;t a party to anything
              between a league and its players or captains, including draft results and trades
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="SMS Terms">
          <p>
            RecDraft sends text messages for leagues, such as a captain&apos;s login link for the draft and draft updates. You get them only
            if your league admin added your number with your permission. How many depends on your league; usually a few per season.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Reply STOP to stop getting texts from RecDraft, and START to get them again.</li>
            <li>Reply HELP for help, or contact us through the Contact page.</li>
            <li>Message and data rates may apply. Carriers aren&apos;t liable for delayed or undelivered messages.</li>
          </ul>
          <p>
            See{" "}
            <Link href="/sms" className={link}>
              how text messages work
            </Link>{" "}
            and our{" "}
            <Link href="/privacy" className={link}>
              Privacy Policy
            </Link>
            .
          </p>
        </LegalSection>

        <LegalSection title="Your content">
          <p>
            Your league&apos;s information stays yours. You give us permission to store, copy, display and send it only as needed to run
            RecDraft for you, for example showing names and photos on your public draft boards and sending login links. This permission ends
            when the content is deleted, except for copies kept briefly in backups and anything we must keep by law.
          </p>
          <p>If you send us ideas or feedback, we may use them to improve RecDraft without owing you anything.</p>
          <p>
            If something on RecDraft shouldn&apos;t be there (for example, your photo or information was added without permission),{" "}
            <Link href="/contact?topic=privacy" className={link}>
              tell us
            </Link>{" "}
            and we&apos;ll look into it and may remove it.
          </p>
        </LegalSection>

        <LegalSection title="Please don't">
          <ul className="list-disc space-y-1 pl-5">
            <li>Use RecDraft for anything illegal, or to harass, threaten, discriminate against or harm anyone</li>
            <li>
              Add information or photos you don&apos;t have the right to, or content that&apos;s offensive or infringes someone&apos;s
              rights
            </li>
            <li>Send spam or unwanted messages using RecDraft</li>
            <li>Try to get into leagues, accounts or data that aren&apos;t yours, or get around limits like private seasons</li>
            <li>Overload, scrape, copy, reverse engineer or attack the site</li>
          </ul>
          <p>
            We may remove content, or suspend or close accounts or leagues, that break these terms or put RecDraft or other people at risk.
            We may also do this if the law requires it.
          </p>
        </LegalSection>

        <LegalSection title="Games, injuries and other people">
          <p>
            Sports and other league activities come with a risk of injury. RecDraft has nothing to do with how games are played, and
            isn&apos;t responsible for injuries, damage or loss at or around any league activity, or for what league admins, captains,
            players or anyone else does.
          </p>
        </LegalSection>

        <LegalSection title="Fees">
          <p>
            RecDraft is free during the beta. If we start charging, we&apos;ll show the price and get your agreement before you&apos;re
            charged anything.
          </p>
        </LegalSection>

        <LegalSection title="Other sites">
          <p>
            Leagues can link to their own sites, schedules or sponsors. We don&apos;t control those sites and aren&apos;t responsible for
            them.
          </p>
        </LegalSection>

        <LegalSection title="No warranties">
          <p className="font-medium">
            RecDraft is provided &quot;as is&quot; and &quot;as available&quot;. To the fullest extent the law allows, we make no promises
            or warranties of any kind, including that it will be available, on time, secure, accurate or free of errors, or fit for a
            particular purpose.
          </p>
        </LegalSection>

        <LegalSection title="Limit on our liability">
          <p className="font-medium">
            To the fullest extent the law allows, we aren&apos;t liable for any indirect, incidental, special, consequential or punitive
            damages, or for lost data, profits or goodwill, arising from RecDraft or these terms. Our total liability for any claim is
            limited to the greater of the amount you paid us in the 12 months before the claim, or $50.
          </p>
          <p>Some places don&apos;t allow some of these limits, so they may not all apply to you.</p>
        </LegalSection>

        <LegalSection title="Your responsibility to us">
          <p>
            If someone makes a claim against us because of content you added, how you ran your league, or your breaking these terms or the
            law, you agree to cover our reasonable costs and losses from it (including legal fees), to the extent the law allows.
          </p>
        </LegalSection>

        <LegalSection title="Changes and ending">
          <p>
            We may update these terms. If a change is significant, we&apos;ll tell league admins (for example by email or on the site)
            before it takes effect. Using RecDraft after a change means you accept it. We may change or stop RecDraft, and if we shut it
            down we&apos;ll try to give league admins time to export their data.
          </p>
        </LegalSection>

        <LegalSection title="The legal bits">
          <ul className="list-disc space-y-1 pl-5">
            {LEGAL.governingState && (
              <li>
                These terms are governed by the laws of the State of {LEGAL.governingState}, without regard to conflict-of-law rules, and
                any dispute will be handled in the state or federal courts there.
              </li>
            )}
            <li>If part of these terms can&apos;t be enforced, the rest still applies.</li>
            <li>If we don&apos;t enforce something right away, we haven&apos;t given up the right to later.</li>
            <li>
              These terms and the Privacy Policy are the whole agreement about RecDraft. You can&apos;t transfer them to someone else; we
              can if RecDraft is sold or reorganized.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Questions">
          <p>
            <Link href="/contact" className={link}>
              Contact us
            </Link>{" "}
            any time{LEGAL.noticeEmail ? `, or email ${LEGAL.noticeEmail} for legal notices` : ""}.
          </p>
        </LegalSection>
      </div>
    </Page>
  );
}
