import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { Suspense } from "react";
import { Page } from "@/components/ui";
import { siteContent } from "@/lib/site-content";
import { SimpleText } from "@/lib/simple-text";

export const metadata = {
  title: "About",
  ...pageMeta(
    "/about",
    "Why RecDraft exists and how it works: live draft boards for recreational sports leagues, built for organizers, captains and players.",
  ),
};

export default function AboutPage() {
  return (
    <Page title="About RecDraft">
      <div className="space-y-4 text-neutral-700 dark:text-neutral-300">
        <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
          <About />
        </Suspense>
        <p className="pt-2">
          Questions or ideas?{" "}
          <Link href="/contact" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Get in touch
          </Link>
          .
        </p>
      </div>
    </Page>
  );
}

async function About() {
  const { body } = await siteContent("about");
  return <SimpleText text={body} />;
}
