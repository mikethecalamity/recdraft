/**
 * The shareable team list ("roster sheet"): every team with its captain on top and
 * its players grouped by position, alphabetical, with no picks or rounds. Each team
 * gets its own color from a fixed palette, in draft order, so the same season always
 * looks the same.
 */

/** Distinct, easy-on-the-eyes header colors */
export const TEAM_COLORS = [
  // Light enough that black team names read well on every one
  "#E3B98F", // camel
  "#B9E0E2", // powder blue
  "#F7DF9E", // butter
  "#C8D9B0", // sage
  "#EDB6B8", // dusty rose
  "#C9C0F5", // lavender
  "#F7B892", // apricot
  "#A8DEC6", // mint
  "#DCC7C2", // mauve
  "#B5D5F2", // sky
  "#F0D48A", // saffron
  "#C5D69B", // olive
  "#F9CE8C", // marigold
  "#B8CFC9", // eucalyptus
  "#DECBE8", // lilac
  "#FFC2C2", // coral
];

/** Black or white text, whichever reads better on the color */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#111111" : "#ffffff";
}

export interface SheetTeam {
  name: string;
  color: string;
  text: string;
  captain: string | null;
  /** The captain's position this season, if positions are used */
  captainPosition: string | null;
  groups: { position: string | null; color: string | null; players: string[] }[];
}

/**
 * Whether any text might not fit its card. Only those cards are clipped: clipping masks every line of text on the card,
 * and doing it on all of them took nearly 30 times as long to draw.
 */
export function mayOverflow(team: SheetTeam, cardWidth: number): boolean {
  // Generous guesses at the width of 24px bold text; capitals are wider. Team names are 28px (1.17 times that) and have
  // room for two lines; 1.7 leaves some for uneven wrapping
  const width = (text: string) => [...text].reduce((w, c) => w + (/[a-z .'-]/.test(c) ? 14 : 19), 0);
  const wide = (text: string, taken = 32) => width(text) + taken > cardWidth;
  const inHeader = (text: string, lines: number) => width(text) * 1.17 <= (cardWidth - 32) * lines;
  return (
    !inHeader(team.name, 1.7) ||
    team.name.split(" ").some((word) => !inHeader(word, 1)) ||
    // Without a position, the captain sits beside a bigger badge, with padding
    wide(team.captain ?? "", team.captainPosition ? 32 : 72) ||
    team.groups.some((g) => wide(g.position ?? "") || g.players.some(wide))
  );
}

export function buildRosterSheet(input: {
  teams: { id: string; name: string; captainId: string; draftSlot: number | null; color?: string | null }[];
  /** Player ids on each team (after trades), captain included */
  members: Record<string, string[]>;
  name: (playerId: string) => string;
  /** The league's default sort (first or last name); falls back to the name */
  sortKey?: (playerId: string) => string;
  positionOf: (playerId: string) => string | null;
  /** League order; empty when the season doesn't use positions */
  positions: { id: string; name: string; color: string }[];
  captainOnTeam: boolean;
}): SheetTeam[] {
  const keyOf = input.sortKey ?? input.name;
  const byKey = (a: string, b: string) => keyOf(a).localeCompare(keyOf(b), undefined, { sensitivity: "base" });
  const ordered = [...input.teams].sort((a, b) => (a.draftSlot ?? 999) - (b.draftSlot ?? 999) || a.name.localeCompare(b.name));
  return ordered.map((t, i) => {
    const color = /^#[0-9a-f]{6}$/i.test(t.color ?? "") ? t.color! : TEAM_COLORS[i % TEAM_COLORS.length];
    const players = (input.members[t.id] ?? []).filter((id) => id !== t.captainId);
    const captainPos = t.captainId ? input.positions.find((p) => p.id === input.positionOf(t.captainId)) : undefined;
    const groups = input.positions.length
      ? [
          ...input.positions.map((p) => ({
            position: p.name,
            color: p.color,
            players: players
              .filter((id) => input.positionOf(id) === p.id)
              .sort(byKey)
              .map(input.name),
          })),
          {
            position: "Other",
            color: null,
            players: players
              .filter((id) => !input.positions.some((p) => p.id === input.positionOf(id)))
              .sort(byKey)
              .map(input.name),
          },
          // The captain's position shows even if no one else plays it (they're listed at its top)
        ].filter((g) => g.players.length || (captainPos && g.position === captainPos.name))
      : [{ position: null, color: null, players: [...players].sort(byKey).map(input.name) }];
    return {
      name: t.name,
      color,
      text: textOn(color),
      captain: t.captainId ? input.name(t.captainId) : null,
      captainPosition: captainPos?.name ?? null,
      groups,
    };
  });
}
