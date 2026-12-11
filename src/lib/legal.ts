/**
 * Details the Terms and Privacy pages need from the business. Fill these in
 * (with a lawyer) before charging: until then the sentences that use them are
 * left out or kept general.
 */
export const LEGAL = {
  /** Legal name of the business that runs RecDraft, e.g. "RecDraft LLC" */
  operator: "",
  /** State whose laws govern the Terms, e.g. "New York" */
  governingState: "",
  /** Email for legal and privacy notices, e.g. "privacy@recdraft.app" */
  noticeEmail: "",
  /** Shown at the top of both pages */
  updated: "December 11, 2026",
};

/** "RecDraft" or "RecDraft LLC (“RecDraft”)" */
export const operatorName = () => (LEGAL.operator ? `${LEGAL.operator} ("RecDraft", "we", "us")` : `RecDraft ("we", "us")`);
