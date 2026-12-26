import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";
import { mayOverflow, type SheetTeam } from "./roster-sheet";

// Geist (SIL Open Font License, assets/fonts/Geist-LICENSE.txt), read once
const fonts = Promise.all(
  (
    [
      ["Geist-Regular.ttf", 400, "normal"],
      ["Geist-Bold.ttf", 700, "normal"],
      ["Geist-Italic.ttf", 400, "italic"],
    ] as const
  ).map(async ([file, weight, style]) => ({
    name: "Geist",
    data: await readFile(join(process.cwd(), "assets/fonts", file)),
    weight,
    style,
  })),
);

const WIDTH = 1600;
const PAD = 48;
const GAP = 28;
const LINE = 34;

/** Rough height of one team card, to size the image */
function cardHeight(team: SheetTeam, cardWidth: number): number {
  const headerLines = team.name.length * 15 > cardWidth - 32 ? 2 : 1;
  const groups = team.groups.reduce((h, g) => h + (g.position ? 30 : 0) + g.players.length * LINE + 10, 0);
  // The captain sits at the top of their position's group (or on their own line without positions)
  const captain = team.captainPosition ? LINE : 54;
  return 24 + headerLines * 34 + captain + groups + 16;
}

/**
 * The roster sheet as a PNG, drawn once and then kept for up to 30 days. It's kept by exactly
 * what's on it, so any change draws a new one (except a new font file: change this code too). Callers check who may see
 * the rosters before asking.
 */
export async function rosterPng(title: string, subtitle: string, teams: SheetTeam[]): Promise<Uint8Array> {
  "use cache: remote";
  cacheLife("max");
  return new Uint8Array(await (await rosterImage(title, subtitle, teams)).arrayBuffer());
}

/** Season title, then a grid of team cards. */
async function rosterImage(title: string, subtitle: string, teams: SheetTeam[]): Promise<ImageResponse> {
  const cols = teams.length <= 4 ? Math.max(teams.length, 1) : teams.length <= 6 ? 3 : 4;
  const cardWidth = Math.floor((WIDTH - PAD * 2 - GAP * (cols - 1)) / cols);
  const rows: SheetTeam[][] = [];
  for (let i = 0; i < teams.length; i += cols) rows.push(teams.slice(i, i + cols));
  const rowHeights = rows.map((r) => Math.max(...r.map((t) => cardHeight(t, cardWidth))));
  const height = PAD + 110 + rowHeights.reduce((s, h) => s + h + GAP, 0) + 40 + PAD;

  return new ImageResponse(
    <div
      style={{ width: WIDTH, height, display: "flex", flexDirection: "column", background: "#ffffff", padding: PAD, fontFamily: "Geist" }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: 84,
          border: "3px solid #111",
          borderRadius: 10,
          background: "#f1f1f1",
          fontSize: 52,
          fontWeight: 700,
          color: "#111",
          marginBottom: 26,
        }}
      >
        {title}
      </div>
      {rows.map((row, ri) => (
        <div key={ri} style={{ display: "flex", gap: GAP, marginBottom: GAP, height: rowHeights[ri] }}>
          {row.map((t) => (
            <div
              key={t.name}
              style={{
                width: cardWidth,
                display: "flex",
                flexDirection: "column",
                border: "3px solid #111",
                borderRadius: 8,
                overflow: mayOverflow(t, cardWidth) ? "hidden" : "visible",
                background: "#fff",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  textAlign: "center",
                  padding: "12px 16px",
                  background: t.color,
                  color: "#111111", // team names always black
                  fontSize: 28,
                  fontWeight: 700,
                  borderBottom: "3px solid #111",
                  borderTopLeftRadius: 5,
                  borderTopRightRadius: 5,
                }}
              >
                {t.name}
              </div>
              {t.captain && !t.captainPosition && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "14px 12px 6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 26, fontWeight: 700, color: "#111" }}>
                    <Badge />
                    {t.captain}
                  </div>
                </div>
              )}
              {t.groups.map((g) => (
                <div
                  key={g.position ?? "all"}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingBottom: 10 }}
                >
                  {g.position && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 16,
                        fontWeight: 700,
                        letterSpacing: 2,
                        textTransform: "uppercase",
                        color: "#666",
                        marginTop: 6,
                        height: 24,
                      }}
                    >
                      {g.position}
                    </div>
                  )}
                  {t.captain && t.captainPosition && g.position === t.captainPosition && (
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 24, fontWeight: 700, color: "#111", height: LINE }}
                    >
                      <Badge small />
                      {t.captain}
                    </div>
                  )}
                  {g.players.map((p) => (
                    <div key={p} style={{ display: "flex", fontSize: 24, color: "#222", height: LINE, alignItems: "center" }}>
                      {p}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "flex-end", fontSize: 18, color: "#888", marginTop: "auto" }}>{subtitle}</div>
    </div>,
    { width: WIDTH, height, fonts: await fonts },
  );
}

/** The captain's gold C */
function Badge({ small = false }: { small?: boolean }) {
  const size = small ? 24 : 30;
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        width: size,
        height: size,
        borderRadius: size / 2,
        background: "#f59e0b",
        color: "#fff",
        fontSize: small ? 16 : 20,
        fontWeight: 700,
        fontStyle: "italic",
      }}
    >
      C
    </div>
  );
}
