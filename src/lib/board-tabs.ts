/** Board tabs that have their own address: /league/season/teams, /b/<token>/mock-draft, … */
export const TAB_PATHS = { board: "board", "mock-draft": "mock", teams: "teams", players: "available" } as const;

export type LinkableTab = (typeof TAB_PATHS)[keyof typeof TAB_PATHS];

/** "mock-draft" → "mock"; unknown → null */
export function tabFromPath(path: string): LinkableTab | null {
  return (TAB_PATHS as Record<string, LinkableTab>)[path] ?? null;
}

/** "mock" → "mock-draft"; tabs without an address → null */
export function pathForTab(tab: string): string | null {
  return Object.entries(TAB_PATHS).find(([, t]) => t === tab)?.[0] ?? null;
}
