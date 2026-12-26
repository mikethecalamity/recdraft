import "server-only";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { loadBoard } from "@/lib/board-data";
import { rosterPng } from "@/lib/roster-image";
import { buildRosterSheet } from "@/lib/roster-sheet";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Print rosters (a season's, or a league's latest): the season's teams (captain on top, players by position, alphabetical, no picks
 * or rounds) as a PNG, GIF or PDF (?as=), ?as=print for the print dialog, or ?as=embed for other sites.
 * Anyone who can see the board can get it, once every pick is in.
 */
export async function rosterResponse(request: Request, leagueSlug: string, seasonSlug: string): Promise<Response> {
  const as = new URL(request.url).searchParams.get("as") ?? "png";
  const data = await loadBoard(leagueSlug, seasonSlug);
  if (data.season.status !== "complete" && data.season.status !== "locked") {
    return new Response("Rosters are ready once every pick is in.", { status: 404 });
  }
  // Header colors picked on the Captains page
  const { data: colors } = await createAdminClient()
    .from("teams")
    .select("id, color")
    .eq("season_id", data.season.id)
    .returns<{ id: string; color: string | null }[]>();
  const colorOf = new Map((colors ?? []).map((t) => [t.id, t.color]));
  const members: Record<string, string[]> = {};
  for (const [playerId, teamId] of Object.entries(data.currentTeam)) (members[teamId] ??= []).push(playerId);
  const teams = buildRosterSheet({
    teams: data.teams.map((t) => ({ id: t.id, name: t.name, captainId: t.captainId, draftSlot: t.slot, color: colorOf.get(t.id) })),
    members,
    name: (id) => data.players[id]?.name ?? "Unknown player",
    sortKey: (id) => data.players[id]?.sortKey ?? "",
    positionOf: (id) => data.players[id]?.positionId ?? null,
    // The league can have positions this season doesn't use: then nobody has one, and the teams are plain lists
    positions: Object.values(data.players).some((p) => p.positionId) ? data.positions : [],
    captainOnTeam: true,
  });
  const png = await rosterPng(`${data.league.name} – ${data.season.name}`, "Made with RecDraft · recdraft.app", teams);
  const file = `${data.league.slug}-${data.season.slug}-rosters`;
  const send = (body: Uint8Array, type: string, ext: string, inline = false) =>
    new Response(body as BodyInit, {
      headers: {
        "Content-Type": type,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file}.${ext}"`,
        "Cache-Control": "no-store",
      },
    });

  if (as === "gif") return send(await sharp(png).gif().toBuffer(), "image/gif", "gif");
  if (as === "pdf") {
    // One landscape letter page, the rosters as big as they fit (centered, small margins)
    const pdf = await PDFDocument.create();
    pdf.setTitle(`${data.league.name} ${data.season.name} rosters`);
    const img = await pdf.embedPng(png);
    const [pw, ph, margin] = [792, 612, 18];
    const scale = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height);
    const [w, h] = [img.width * scale, img.height * scale];
    pdf.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    return send(await pdf.save(), "application/pdf", "pdf");
  }
  if (as === "embed") {
    // Same rosters as last time: the browser keeps its copy (304)
    const etag = `"${createHash("sha1").update(png).digest("base64url")}"`;
    const headers = { ETag: etag, "Cache-Control": "private, max-age=300", "Content-Type": "image/png" };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(png as BodyInit, { headers: { ...headers, "Content-Disposition": `inline; filename="${file}.png"` } });
  }
  return send(png, "image/png", "png", as === "print");
}
