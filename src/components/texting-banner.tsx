import { textingStatus } from "@/lib/sms";
import { TestTextingButton } from "./test-texting-button";

/**
 * For admins: a strip at the top while texting is off (Twilio not set up, not
 * approved, or not reachable). RecDraft re-checks every few minutes and the strip
 * goes away by itself; site admins can also test the connection right away.
 */
export async function TextingBanner({ siteAdmin, className = "" }: { siteAdmin: boolean; className?: string }) {
  const status = await textingStatus();
  if (status.ready) return null;
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 ${className} px-4 py-2 text-center text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100`}
    >
      <span>
        <span className="font-semibold">Texting is off.</span> {status.reason} Captain and mock draft links go out by email until it&apos;s
        back.
      </span>
      {siteAdmin && <TestTextingButton />}
    </div>
  );
}
