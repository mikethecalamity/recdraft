/**
 * The shareable team list ("roster sheet"): every team with its captain on top and
 * its players grouped by position, alphabetical, with no picks or rounds. Each team
 * gets its own color from a fixed palette, in draft order, so the same season always
 * looks the same.
 */

/** Distinct, easy-on-the-eyes header colors */
export const TEAM_COLORS = [
  "#D4A373", // camel
  "#A8DADC", // powder blue
  "#F4D58D", // butter
  "#B5C99A", // sage
  "#E5989B", // dusty rose
  "#9D8DF1", // lavender
  "#F28C5B", // apricot
  "#6CC4A1", // mint
  "#C9ADA7", // mauve
  "#7FB7E6", // sky
  "#E9C46A", // saffron
  "#90A955", // olive
  "#F6BD60", // marigold
  "#84A59D", // eucalyptus
  "#CDB4DB", // lilac
  "#FF9F9F", // coral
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
  groups: { position: string | null; color: string | null; players: string[] }[];
}

export function buildRosterSheet(input: {
  teams: { id: string; name: string; captainId: string; draftSlot: number | null }[];
  /** Player ids on each team (after trades), captain included */
  members: Record<string, string[]>;
  name: (playerId: string) => string;
  positionOf: (playerId: string) => string | null;
  /** League order; empty when the season doesn't use positions */
  positions: { id: string; name: string; color: string }[];
  captainOnTeam: boolean;
}): SheetTeam[] {
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
  const ordered = [...input.teams].sort((a, b) => (a.draftSlot ?? 999) - (b.draftSlot ?? 999) || a.name.localeCompare(b.name));
  return ordered.map((t, i) => {
    const color = TEAM_COLORS[i % TEAM_COLORS.length];
    const players = (input.members[t.id] ?? []).filter((id) => id !== t.captainId);
    const groups = input.positions.length
      ? [
          ...input.positions.map((p) => ({
            position: p.name,
            color: p.color,
            players: players
              .filter((id) => input.positionOf(id) === p.id)
              .map(input.name)
              .sort(byName),
          })),
          {
            position: "Other",
            color: null,
            players: players
              .filter((id) => !input.positions.some((p) => p.id === input.positionOf(id)))
              .map(input.name)
              .sort(byName),
          },
        ].filter((g) => g.players.length)
      : [{ position: null, color: null, players: players.map(input.name).sort(byName) }];
    return { name: t.name, color, text: textOn(color), captain: t.captainId ? input.name(t.captainId) : null, groups };
  });
}
