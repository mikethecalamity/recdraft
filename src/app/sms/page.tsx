import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { LegalSection } from "@/components/legal";
import { Page } from "@/components/ui";

export const metadata = {
  title: "Text messages",
  ...pageMeta("/sms", "How and when RecDraft sends text messages to captains and players, and how to stop them."),
};

const link = "text-emerald-700 hover:underline dark:text-emerald-400";

/** How players end up getting texts from RecDraft (also the opt-in description for carriers). */
export default function SmsPage() {
  return (
    <Page title="Text messages from RecDraft">
      <div className="space-y-6 text-neutral-700 dark:text-neutral-300">
        <p>
          RecDraft runs live player drafts for recreational sports leagues. Leagues use it to text team captains their personal login link
          for the draft, and occasional updates about it.
        </p>

        <LegalSection title="How you sign up">
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              When you join a league that uses RecDraft, you give the league your mobile number (for example on the league&apos;s sign-up
              form) and agree to get draft texts from it.
            </li>
            <li>A league admin adds your number to the league&apos;s player list in RecDraft.</li>
            <li>
              If you&apos;re a captain, the admin sends you your login link from RecDraft before the draft. That&apos;s the first text you
              get, and it says it&apos;s from your league via RecDraft.
            </li>
          </ol>
          <p>Nobody is added to texts by buying anything, and the texts are never marketing.</p>
        </LegalSection>

        <LegalSection title="What the sign-up form says">
          <p>Next to the mobile number on the league&apos;s registration form, players see this box (not checked for them):</p>
          <label className="flex items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm dark:border-neutral-800 dark:bg-neutral-900">
            <input type="checkbox" disabled className="mt-1" aria-label="Example consent checkbox" />
            <span>
              I agree to receive text messages from [League] via RecDraft about the league draft (like my captain link). Message frequency
              varies, usually a few per season. Message and data rates may apply. Reply STOP to opt out, HELP for help.
            </span>
          </label>
          <p>Agreeing isn&apos;t required to join the league. Players who don&apos;t agree aren&apos;t texted.</p>
        </LegalSection>

        <LegalSection title="What the texts look like">
          <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm dark:border-neutral-800 dark:bg-neutral-900">
            BVLA via RecDraft: Hi Jamie, here&apos;s your captain link for the 2027 Spring draft: https://recdraft.app/c/… Reply STOP to opt
            out.
          </p>
          <p>How many you get depends on your league; usually a few per season.</p>
        </LegalSection>

        <LegalSection title="Stopping texts and getting help">
          <ul className="list-disc space-y-1 pl-5">
            <li>Reply STOP to any text to stop getting them. You&apos;ll get one confirmation and nothing after that.</li>
            <li>Reply START to get them again.</li>
            <li>
              Reply HELP for help, or reach us through the{" "}
              <Link href="/contact" className={link}>
                Contact page
              </Link>
              .
            </li>
            <li>Message and data rates may apply. Carriers aren&apos;t liable for delayed or undelivered messages.</li>
          </ul>
        </LegalSection>

        <LegalSection title="Your number">
          <p>
            Your number is used only for your league&apos;s draft messages. We never sell or share it, or your consent to get texts, for
            anyone&apos;s marketing. See the{" "}
            <Link href="/privacy" className={link}>
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link href="/terms" className={link}>
              Terms
            </Link>
            .
          </p>
        </LegalSection>
      </div>
    </Page>
  );
}
