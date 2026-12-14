import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { Fragment, type ReactNode } from "react";
import { Page } from "@/components/ui";

export const metadata = {
  title: "FAQ",
  ...pageMeta(
    "/faq",
    "Common questions about running a rec league draft on RecDraft: captain links, queues, trades, package deals, privacy and more.",
  ),
};

type Faq = { q: string; a: ReactNode; text: string };

const link = (href: string, label: string) => (
  <Link href={href} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
    {label}
  </Link>
);

/** Approved wording from the launch and marketing chat (Dec 13, 2026). `text` is the plain answer for search engines. */
const SECTIONS: { title: string; items: Faq[] }[] = [
  {
    title: "General",
    items: [
      {
        q: "What is RecDraft?",
        a: (
          <>
            A shared, live draft board for rec leagues. Captains make their picks from their phones or computers.{" "}
            {link("/help/what-is-recdraft", "Watch the one-minute video.")}
          </>
        ),
        text: "A shared, live draft board for rec leagues. Captains make their picks from their phones or computers.",
      },
      {
        q: "Is there an app?",
        a: "No download needed. RecDraft runs in your browser, on your phone or your computer.",
        text: "No download needed. RecDraft runs in your browser, on your phone or your computer.",
      },
      {
        q: "How can my league use RecDraft?",
        a: <>RecDraft is invite-only during the beta. Request access on the home page or {link("/request-access", "here")}.</>,
        text: "RecDraft is invite-only during the beta. Request access on the home page.",
      },
      {
        q: "Why did I get a text or email from RecDraft?",
        a: (
          <>
            Your league uses RecDraft to send captain links. Reply STOP to stop texts. {link("/sms", "Why did I get a text from RecDraft?")}
          </>
        ),
        text: "Your league uses RecDraft to send captain links. Reply STOP to stop texts.",
      },
    ],
  },
  {
    title: "Captains",
    items: [
      {
        q: "Do I need an account?",
        a: "No. Your league admin sends you a personal link that opens your team. It works all season, so keep it somewhere safe.",
        text: "No. Your league admin sends you a personal link that opens your team. It works all season, so keep it somewhere safe.",
      },
      {
        q: "What's the queue?",
        a: "Your ranked list of players you'd like. Add players with + on the Players tab and drag them into order. Players drop off when they're drafted, or when your team can't take their position anymore.",
        text: "Your ranked list of players you'd like. Add players with + on the Players tab and drag them into order. Players drop off when they're drafted, or when your team can't take their position anymore.",
      },
      {
        q: "What's a package deal?",
        a: "Two players who must be on the same team. When one is drafted, the other joins that team in a set round.",
        text: "Two players who must be on the same team. When one is drafted, the other joins that team in a set round.",
      },
      {
        q: "What's “Average pick”?",
        a: "Where a player has usually been drafted in past seasons. Recent seasons carry more weight.",
        text: "Where a player has usually been drafted in past seasons. Recent seasons carry more weight.",
      },
      {
        q: "Can I make trades?",
        a: "Yes, after the draft. Propose one on the Trades tab and the other captain accepts. Some leagues also need an admin to approve it.",
        text: "Yes, after the draft. Propose one on the Trades tab and the other captain accepts. Some leagues also need an admin to approve it.",
      },
      {
        q: "Can I practice?",
        a: "Yes. Make your own mock draft. Only you and your league admins can see it.",
        text: "Yes. Make your own mock draft. Only you and your league admins can see it.",
      },
    ],
  },
  {
    title: "Admins",
    items: [
      {
        q: "How do I run a draft?",
        a: <>Set up the season, add players, choose captains and start the draft. The {link("/help", "Help page")} has the full guide.</>,
        text: "Set up the season, add players, choose captains and start the draft. The Help page has the full guide.",
      },
      {
        q: "Can I set the draft order myself?",
        a: "Yes, Random or Fixed. You can also limit a captain to part of the order (like picks 1–4), and Random respects it.",
        text: "Yes, Random or Fixed. You can also limit a captain to part of the order (like picks 1–4), and Random respects it.",
      },
      {
        q: "Can others help run the league?",
        a: "Yes. Add them on the Admins page.",
        text: "Yes. Add them on the Admins page.",
      },
    ],
  },
  {
    title: "Privacy",
    items: [
      {
        q: "Who sees phone numbers and emails?",
        a: "League admins always see them. Captains see them after the draft is locked, either for everyone or just their own team, depending on a league setting. They never appear on the public board.",
        text: "League admins always see them. Captains see them after the draft is locked, either for everyone or just their own team, depending on a league setting. They never appear on the public board.",
      },
      {
        q: "Is the draft board public?",
        a: "In a public league, yes, and a league setting can show last initials instead of last names. A private league or season stays hidden: only its admins, its captains and people the admins send the private board link to can see the board.",
        text: "In a public league, yes, and a league setting can show last initials instead of last names. A private league or season stays hidden: only its admins, its captains and people the admins send the private board link to can see the board.",
      },
    ],
  },
  {
    title: "Troubleshooting",
    items: [
      {
        q: "I lost my captain link.",
        a: "Ask your league admin to send it again. They can resend it any time.",
        text: "Ask your league admin to send it again. They can resend it any time.",
      },
      {
        q: "I never got my captain link.",
        a: "Check your spam folder, then ask your league admin to resend it.",
        text: "Check your spam folder, then ask your league admin to resend it.",
      },
      {
        q: "The board looks out of date.",
        a: "Refresh the page.",
        text: "Refresh the page.",
      },
    ],
  },
];

/** Common questions, grouped, each opening in place (handy on a phone). */
export default function FaqPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: SECTIONS.flatMap((s) =>
      s.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.text } })),
    ),
  };
  return (
    <Page title="FAQ">
      <p className="-mt-2 text-neutral-600 dark:text-neutral-400">
        Quick answers to common questions. Still stuck? {link("/contact", "Contact us")}.
      </p>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {SECTIONS.map((s) => (
        <section key={s.title} className="space-y-2">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {s.items.map((f) => (
              <Fragment key={f.q}>
                <details className="group px-4 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden className="shrink-0 text-neutral-400 transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="pt-2 text-neutral-600 dark:text-neutral-300">{f.a}</p>
                </details>
              </Fragment>
            ))}
          </div>
        </section>
      ))}
    </Page>
  );
}
