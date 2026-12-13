import { compareByName, type NameSort } from "./name-sort";

type Person = { first_name: string; last_name: string };

/**
 * Captains' first names in name order for a short summary: "Ashley, Nate G., Nate M., Tyler".
 * A last initial is added only where first names repeat.
 */
export function captainFirstNames(captains: Person[], sort: NameSort): string[] {
  const sorted = [...captains].sort((a, b) => compareByName(a, b, sort));
  const count = new Map<string, number>();
  for (const c of sorted) count.set(c.first_name.trim().toLowerCase(), (count.get(c.first_name.trim().toLowerCase()) ?? 0) + 1);
  return sorted.map((c) => {
    const first = c.first_name.trim();
    const initial = c.last_name.trim()[0]?.toUpperCase();
    return (count.get(first.toLowerCase()) ?? 0) > 1 && initial ? `${first} ${initial}.` : first;
  });
}
