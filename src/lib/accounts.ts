/** Why an account can't be deleted, or null when it can. */
export function deleteBlocker(
  account: { id: string; email: string },
  opts: {
    me: string;
    siteAdminEmails: Set<string>;
    /** league id → owner user ids */
    owners: Map<string, string[]>;
    leagueNames: Map<string, string>;
  },
): string | null {
  if (account.id === opts.me) return "This is your own account.";
  if (opts.siteAdminEmails.has(account.email.toLowerCase())) return "Remove them as a site admin first.";
  const only = [...opts.owners]
    .filter(([, ids]) => ids.length === 1 && ids[0] === account.id)
    .map(([l]) => opts.leagueNames.get(l) ?? "a league");
  if (only.length) return `Only owner of ${only.join(", ")}. Make someone else an owner (or delete the league) first.`;
  return null;
}
