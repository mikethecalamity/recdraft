/** Contact form topics (value is stored; label is shown). */
export const TOPICS = [
  { value: "problem", label: "Report a problem" },
  { value: "question", label: "Question about using RecDraft" },
  { value: "league", label: "Help with my league or account" },
  { value: "billing", label: "Billing" },
  { value: "idea", label: "Feature idea" },
  { value: "privacy", label: "Privacy or data request" },
  { value: "other", label: "Something else" },
] as const;

export type Topic = (typeof TOPICS)[number]["value"];

export const isTopic = (v: string): v is Topic => TOPICS.some((t) => t.value === v);
