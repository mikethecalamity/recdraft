import { Icon } from "@/components/icon";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { Page } from "@/components/ui";
import { GUIDES } from "@/lib/guides";

export const metadata = {
  title: "Help",
  ...pageMeta("/help", "Short videos that show how RecDraft works, for rec league organizers and captains."),
};

/** Video guides (more to come). */
export default function HelpPage() {
  return (
    <Page title="Help">
      <p className="text-neutral-600 dark:text-neutral-400">Short videos that show how RecDraft works.</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link
              href={`/help/${g.slug}`}
              className="flex gap-3 rounded-xl border border-neutral-200 p-3 hover:border-emerald-500 dark:border-neutral-800"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small static poster */}
              <img
                src={g.poster}
                alt=""
                className={`shrink-0 rounded-md object-cover ${g.landscape ? "h-[72px] w-32" : "h-24 w-[54px]"}`}
              />
              <span className="space-y-1">
                <span className="block font-semibold">
                  <Icon name="play" /> {g.title}
                </span>
                <span className="block text-sm text-neutral-500">{g.description}</span>
                <span className="block text-xs text-neutral-400">
                  {g.minutes} minute{g.minutes === 1 ? "" : "s"}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/faq" className="block rounded-xl border border-neutral-200 p-3 hover:border-emerald-500 dark:border-neutral-800">
        <span className="block font-semibold">FAQ</span>
        <span className="block text-sm text-neutral-500">Quick answers: captain links, the queue, trades, privacy, texts and more.</span>
      </Link>
    </Page>
  );
}
