import { notFound } from "next/navigation";
import { pageMeta } from "@/lib/seo";
import { GuideVideo } from "@/components/guide-video";
import { Page } from "@/components/ui";
import { GUIDES, guide as findGuide } from "@/lib/guides";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ guide: g.slug }));
}

export async function generateMetadata({ params }: PageProps<"/help/[guide]">) {
  const g = findGuide((await params).guide);
  return g
    ? { title: g.title, ...pageMeta(`/help/${g.slug}`, g.description), openGraph: { title: g.title, description: g.description } }
    : { title: "Help" };
}

/** One guide video, public: /help/captain */
export default async function GuidePage({ params }: PageProps<"/help/[guide]">) {
  const g = findGuide((await params).guide);
  if (!g) notFound();
  return (
    <Page title={g.title} back={{ href: "/help", label: "Help" }}>
      <p className="text-neutral-600 dark:text-neutral-400">{g.description}</p>
      <div className={g.landscape ? "" : "mx-auto max-w-sm"}>
        <GuideVideo guide={g} className="max-h-[75vh]" />
      </div>
      <p className="text-sm text-neutral-500">Tap CC in the player to turn on captions.</p>
    </Page>
  );
}
