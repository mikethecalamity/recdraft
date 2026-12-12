import { emailStatus } from "@/lib/email-status";
import { textingStatus } from "@/lib/sms";
import { TestConnectionsButton } from "./test-texting-button";

/**
 * For admins: a strip at the top while email (Resend) or texting (Twilio) is off.
 * RecDraft re-checks every few minutes and the strip goes away by itself; site admins
 * can also test the connections right away.
 */
export async function TextingBanner({ siteAdmin, className = "" }: { siteAdmin: boolean; className?: string }) {
  const [email, texting] = await Promise.all([emailStatus(), textingStatus()]);
  if (email.ready && texting.ready) return null;
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 px-4 py-2 text-center text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100 ${className}`}
    >
      <span className="space-x-2">
        {!email.ready && (
          <span>
            <span className="font-semibold">Email is off.</span> {email.reason} Links can&apos;t be emailed until it&apos;s back up.
          </span>
        )}
        {!texting.ready && (
          <span>
            <span className="font-semibold">Texting is off.</span> {texting.reason}{" "}
            {email.ready ? "Links can only be sent by email until it's back up." : ""}
          </span>
        )}
      </span>
      {siteAdmin && <TestConnectionsButton />}
    </div>
  );
}
