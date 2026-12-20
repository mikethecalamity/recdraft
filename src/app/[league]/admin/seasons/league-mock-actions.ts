"use server";

import { newToken } from "@/lib/token";
import { logActivity } from "@/lib/activity";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireLeagueAdmin } from "@/lib/auth";
import { leagueSender, mockLinkEmail, sendEmail } from "@/lib/email";
import { type MockPick } from "@/lib/mock";
import { saveLeagueMock } from "@/lib/mock-editor-data";
import { linkOrigin } from "@/lib/site-url";
import { sendText, textingStatus, toE164 } from "@/lib/sms";
import { loadSeason, loadSeasonData, seasonProblems } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Saves the league's mock draft (everyone sees it on the board once saved).
 * Admins can change it until the season is locked; before the draft, the season
 * setup has to be sorted out first.
 */
export async function saveMockDraft(
  leagueSlug: string,
  seasonSlug: string,
  order: string[],
  picks: MockPick[],
): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "The season is locked, so its mock draft is final." };
  const data = await loadSeasonData(supabase, season);
  if (season.status === "setup") {
    const problems = seasonProblems(data);
    if (problems.length) return { error: `Fix the season setup first: ${problems[0]}` };
  }
  const r = await saveLeagueMock(createAdminClient(), data, order, picks, user.id);
  if (!r.error) {
    refresh();
    await logActivity({
      leagueId: league.id,
      seasonId: season.id,
      kind: "league_mock_saved",
      actorType: "admin",
      actorLabel: user.email ?? null,
      userId: user.id,
      dedupeMinutes: 10,
    });
  }
  return r;
}

/**
 * Shares making the league's mock draft: a permanent link (/m/<token>) emailed
 * to someone (typed in, or a player from the league). One per season.
 */
export async function shareMockDraft(
  leagueSlug: string,
  seasonSlug: string,
  input: { email?: string; phone?: string; playerId?: string; byEmail: boolean; byText: boolean },
): Promise<{ error?: string; link?: string; emailed?: string; texted?: string; emailError?: string; textError?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status !== "setup" || season.archived_at) return { error: "Mock drafts can only be shared before the draft starts." };
  const db = createAdminClient();
  let email = (input.email ?? "").trim().toLowerCase();
  let phone = (input.phone ?? "").trim();
  let name: string | null = null;
  if (input.playerId) {
    const { data: player } = await db
      .from("players")
      .select("first_name, last_name, player_contacts(email, phone)")
      .eq("id", input.playerId)
      .eq("league_id", league.id)
      .maybeSingle<{ first_name: string; last_name: string; player_contacts: { email: string | null; phone: string | null } | null }>();
    if (!player) return { error: "Player not found." };
    name = `${player.first_name} ${player.last_name}`.trim();
    email = player.player_contacts?.email?.trim().toLowerCase() ?? "";
    phone = player.player_contacts?.phone?.trim() ?? "";
  }
  const byEmail = input.byEmail && !!email;
  const byText = input.byText && !!phone;
  if (!byEmail && !byText)
    return { error: input.playerId ? `${name} has no ${input.byText ? "phone" : "email"} on file.` : "Enter an email or a phone number." };
  if (byEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email." };
  if (byText) {
    const status = await textingStatus();
    if (!status.ready) return { error: `Texting isn't available yet: ${status.reason}` };
    if (!toE164(phone)) return { error: "That phone number doesn't look right." };
  }

  // They get their own mock, promoted to be the official one (the board shows it as they make it)
  const token = newToken();
  const { data: made, error } = await db
    .from("personal_mocks")
    .insert({
      season_id: season.id,
      token,
      kind: "guest",
      player_id: input.playerId ?? null,
      name: name ?? (email || phone),
      email: email || null,
      phone: phone || null,
      created_by: user.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !made) return { error: "Couldn't share it." };
  await db.from("seasons").update({ official_mock_id: made.id }).eq("id", season.id);
  refresh();

  const link = `${await linkOrigin()}/p/${token}`;
  const first = name?.split(" ")[0] ?? "";
  const result: { link: string; emailed?: string; texted?: string; emailError?: string; textError?: string } = { link };
  if (byEmail) {
    const content = mockLinkEmail({ name: first, league: league.name, season: season.name, link });
    const sent = await sendEmail({ from: leagueSender(league), to: email, ...content });
    if (sent.error) result.emailError = sent.error;
    else result.emailed = email;
  }
  if (byText) {
    const hi = first ? `Hi ${first}, you've` : "You've";
    const body = `${league.name} via RecDraft: ${hi} been asked to make the mock draft for the ${season.name} draft: ${link} Reply STOP to opt out.`;
    const sent = await sendText(phone, body);
    if (sent.error) result.textError = sent.error;
    else result.texted = phone;
  }
  // The page switches to "Shared with …" when the admin taps Done
  return result;
}

/** Stops sharing: the guest link no longer works. */
export async function stopSharingMockDraft(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await createAdminClient().from("mock_draft_links").delete().eq("season_id", season.id);
  if (error) return { error: "Couldn't stop sharing." };
  refresh();
  return {};
}

export async function deleteMockDraft(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await supabase.from("mock_drafts").delete().eq("season_id", season.id).is("team_id", null);
  if (error) return { error: "Couldn't delete the mock draft." };
  redirect(`/${league.slug}/admin/seasons/${season.slug}`);
}
