/**
 * Team names in a season must be clearly different: "Fuzzy Dice" and "Fuzzzy Die"
 * would confuse captains on the board. Compared loosely: case, spaces, punctuation,
 * a leading "Team" and doubled letters don't count, and a typo or two still matches.
 */
function squash(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // accents
    .replace(/^\s*(the\s+)?team\s+/, "") // "Team Blue" ~ "Blue"
    .replace(/[^a-z0-9]/g, "")
    .replace(/(.)\1+/g, "$1"); // "fuzzzy" ~ "fuzy"
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** How many typos still count as the same name: none for short names, more for long ones. */
function tolerance(length: number): number {
  return length <= 3 ? 0 : length <= 7 ? 1 : length <= 12 ? 2 : 3;
}

/** The existing name that `name` is too close to, if any. */
export function tooSimilarTeamName(name: string, others: string[]): string | null {
  const mine = squash(name);
  if (!mine) return null;
  for (const other of others) {
    const theirs = squash(other);
    if (!theirs) continue;
    if (distance(mine, theirs) <= tolerance(Math.min(mine.length, theirs.length))) return other;
  }
  return null;
}
