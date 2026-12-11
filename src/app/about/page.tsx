import Link from "next/link";
import { Page } from "@/components/ui";

export const metadata = { title: "About · RecDraft" };

export default function AboutPage() {
  return (
    <Page title="About RecDraft">
      <div className="space-y-4 text-neutral-700 dark:text-neutral-300">
        <p>
          RecDraft runs live drafts for rec leagues. Captains pick their teams from their phones while everyone watches the board fill in,
          whether you&apos;re all in the same bar or spread across town.
        </p>
        <p>
          It started with a volleyball league that wanted its draft night to run smoothly: snake or straight order, captains who play,
          package deals, position limits, and a record of who went where every season.
        </p>
        <h2 className="pt-2 text-lg font-semibold text-neutral-900 dark:text-neutral-100">What it does</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>A live draft board anyone can follow, with team and player views</li>
          <li>Captains draft from their phones with a login link, no app to install</li>
          <li>League settings for rounds, teams, positions, captains and package deals</li>
          <li>Player history across seasons, including drafts from before RecDraft</li>
          <li>Contact info that only admins and captains can see</li>
        </ul>
        <p className="pt-2">
          Questions or ideas? <Link href="/contact" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Get in touch</Link>.
        </p>
      </div>
    </Page>
  );
}
