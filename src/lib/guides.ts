/** Video guides, shown at /help and /help/<slug>. Add more here as they're made. */
export interface Guide {
  slug: string;
  title: string;
  description: string;
  /** Files in public/guide */
  video: string;
  captions: string;
  /** Chapter track, for videos with more than one part */
  chapterFile?: string;
  poster: string;
  /** 16:9 instead of the portrait phone shape */
  landscape?: boolean;
  minutes: number;
  /** Where each part starts (seconds) */
  chapters: { label: string; at: number }[];
}

export const GUIDES: Guide[] = [
  {
    slug: "what-is-recdraft",
    title: "What is RecDraft?",
    description: "A one-minute look at RecDraft for league organizers: setup, draft night and after.",
    video: "/guide/what-is-recdraft.mp4",
    captions: "/guide/what-is-recdraft.vtt",
    poster: "/guide/what-is-recdraft.jpg",
    landscape: true,
    minutes: 1,
    chapters: [],
  },
  {
    slug: "captain",
    title: "A guide for captains",
    description: "Everything a captain needs: before the draft, on draft night, and after.",
    video: "/guide/captain-guide.mp4",
    captions: "/guide/captain-guide.vtt",
    chapterFile: "/guide/captain-guide-chapters.vtt",
    poster: "/guide/captain-guide.jpg",
    minutes: 4,
    chapters: [
      { label: "Before the draft", at: 0 },
      { label: "Draft night", at: 107.4 },
      { label: "After the draft", at: 189.9 },
    ],
  },
];

export const guide = (slug: string) => GUIDES.find((g) => g.slug === slug);
