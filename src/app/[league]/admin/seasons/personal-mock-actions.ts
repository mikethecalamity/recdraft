"use server";

import { escapeHtml } from "./season-logic";
import { newToken } from "@/lib/token";
import { accountFullName } from "@/lib/account-name";
import { logAdminAction } from "@/lib/activity";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireLeagueAdmin } from "@/lib/auth";
import { leagueSender, sendEmail } from "@/lib/email";
import { linkOrigin } from "@/lib/site-url";
import { sendText, textingStatus, toE164 } from "@/lib/sms";
import { loadSeason } from "@/lib/seasons";
import { createAdminClient } from "@/lib/supabase/server";

// ---- Personal mock drafts (people who aren't captains, and admins' own) ----

/**
 * Invites someone to make their own private mock draft: a personal link (/p/<token>) emailed or
 * texted to them (a league player, or a name with an email or phone).
 */
export async function invitePersonalMock(
  leagueSlug: string,
  seasonSlug: string,
  input: { playerId?: string; name?: string; email?: string; phone?: string; byEmail: boolean; byText: boolean },
): Promise<{ error?: string; link?: string; emailed?: string; texted?: string; emailError?: string; textError?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const db = createAdminClient();
  let name = (input.name ?? "").trim();
  let email = (input.email ?? "").trim().toLowerCase();
  let phone = (input.phone ?? "").trim();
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
  if (!name) return { error: "Enter their name." };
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
  // Inviting the same player again reuses their link
  const { data: existing } = input.playerId
    ? await db
        .from("personal_mocks")
        .select("token")
        .eq("season_id", season.id)
        .eq("player_id", input.playerId)
        .eq("kind", "guest")
        .maybeSingle<{ token: string }>()
    : { data: null };
  const token = existing?.token ?? newToken();
  if (!existing) {
    const { error } = await db.from("personal_mocks").insert({
      season_id: season.id,
      token,
      kind: "guest",
      player_id: input.playerId ?? null,
      name,
      email: email || null,
      phone: phone || null,
      created_by: user.id,
    });
    if (error) return { error: "Couldn't make the invite." };
  }
  const result = await sendPersonalLink(league, season, { token, name, email, phone }, byEmail, byText);
  await logAdminAction(league, user, "own_mock_invited", { seasonId: season.id, detail: { name } });
  refresh();
  return result;
}

/** Emails and/or texts someone their personal mock draft link */
async function sendPersonalLink(
  league: { name: string; slug: string },
  season: { name: string },
  row: { token: string; name: string; email: string; phone: string },
  byEmail: boolean,
  byText: boolean,
) {
  const { token, name, email, phone } = row;
  const link = `${await linkOrigin()}/p/${token}`;
  const first = name.split(" ")[0];
  // The editable link goes out only by email or text, never back to the page
  const result: { emailed?: string; texted?: string; emailError?: string; textError?: string } = {};
  if (byEmail) {
    const subject = `Make your own mock draft: ${league.name} ${season.name}`;
    const text = `Hi ${first}!\n\nYou're invited to make your own mock draft for the ${league.name} ${season.name} draft. Put players where you think they'll go. Only you and the league admins see it, and you can change it until the draft is locked.\n\n${link}`;
    const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717"><p style="font-size:22px;font-weight:800;margin:0 0 24px">${escapeHtml(league.name)}</p><h1 style="font-size:20px;margin:0 0 12px">Hi ${escapeHtml(first)}! Make your own ${escapeHtml(season.name)} mock draft</h1><p style="font-size:15px;line-height:1.5;margin:0 0 24px">Put players where you think they'll go. Only you and the league admins see it, and you can change it until the draft is locked.</p><p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Make my mock draft</a></p><p style="font-size:13px;line-height:1.5;color:#737373;margin:0">This link is just for you, so keep it to yourself. Sent by RecDraft for ${escapeHtml(league.name)}.</p></div>`;
    const sent = await sendEmail({ from: leagueSender(league), to: email, subject, text, html });
    if (sent.error) result.emailError = sent.error;
    else result.emailed = email;
  }
  if (byText) {
    const body = `${league.name} via RecDraft: Hi ${first}, you're invited to make your own mock draft for the ${season.name} draft: ${link} Reply STOP to opt out.`;
    const sent = await sendText(phone, body);
    if (sent.error) result.textError = sent.error;
    else result.texted = phone;
  }
  return result;
}

/** An admin's own mock draft (made the first time), then off to it. */
export async function openMyOwnMock(leagueSlug: string, seasonSlug: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const db = createAdminClient();
  const { data: mine } = await db
    .from("personal_mocks")
    .select("token")
    .eq("season_id", season.id)
    .eq("user_id", user.id)
    .eq("kind", "admin")
    .maybeSingle<{ token: string }>();
  let token = mine?.token;
  if (!token) {
    token = newToken();
    const { error } = await db.from("personal_mocks").insert({
      season_id: season.id,
      token,
      kind: "admin",
      user_id: user.id,
      name: accountFullName(user) ?? user.email ?? "Admin",
      email: user.email ?? null,
      created_by: user.id,
    });
    if (error) return { error: "Couldn't start your mock draft." };
  }
  redirect(`/p/${token}`);
}

/** Removes an invited person's (or an admin's) mock draft; their link stops working. */
export async function removePersonalMock(leagueSlug: string, seasonSlug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { error } = await createAdminClient().from("personal_mocks").delete().eq("id", id).eq("season_id", season.id);
  if (error) return { error: "Couldn't remove it." };
  refresh();
  return {};
}

/** A read-only link to share (anyone can open it; its own token, never the editable link) */
export async function personalMockLink(leagueSlug: string, seasonSlug: string, id: string): Promise<{ link?: string; error?: string }> {
  const { league, supabase } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const db = createAdminClient();
  const { data } = await db
    .from("personal_mocks")
    .select("view_token")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ view_token: string | null }>();
  if (!data) return { error: "Not found." };
  let token = data.view_token;
  if (!token) {
    token = newToken();
    const { error } = await db.from("personal_mocks").update({ view_token: token }).eq("id", id);
    if (error) return { error: "Couldn't make a link." };
  }
  return { link: `${await linkOrigin()}/v/${token}` };
}

/** Sends an invited person their editable link again (email and/or text, whatever's on file) */
export async function resendPersonalMock(
  leagueSlug: string,
  seasonSlug: string,
  id: string,
): Promise<{ error?: string; emailed?: string; texted?: string; emailError?: string; textError?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "Mock drafts close when the draft is locked." };
  const { data: row } = await createAdminClient()
    .from("personal_mocks")
    .select("token, name, email, phone, kind")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ token: string; name: string; email: string | null; phone: string | null; kind: string }>();
  if (!row || row.kind !== "guest") return { error: "Not found." };
  const texting = await textingStatus();
  const byEmail = !!row.email;
  const byText = !!row.phone && texting.ready && !!toE164(row.phone);
  if (!byEmail && !byText) return { error: `There's no email${texting.ready ? " or phone" : ""} on file for ${row.name}.` };
  const result = await sendPersonalLink(
    league,
    season,
    { token: row.token, name: row.name, email: row.email ?? "", phone: row.phone ?? "" },
    byEmail,
    byText,
  );
  await logAdminAction(league, user, "own_mock_invited", { seasonId: season.id, detail: { name: row.name, resent: true } });
  return result;
}

/** Makes someone's own mock the official one (the board shows it, live as they edit it) */
export async function promotePersonalMock(leagueSlug: string, seasonSlug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "The draft is locked." };
  const db = createAdminClient();
  const { data: mock } = await db
    .from("personal_mocks")
    .select("id, name")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ id: string; name: string }>();
  if (!mock) return { error: "Not found." };
  const { error } = await db.from("seasons").update({ official_mock_id: mock.id }).eq("id", season.id);
  if (error) return { error: "Couldn't make it official." };
  await logAdminAction(league, user, "official_mock_set", { seasonId: season.id, detail: { name: mock.name } });
  refresh();
  return {};
}

/** Unsets the official mock (the board shows none until another is picked) */
export async function unsetOfficialMock(leagueSlug: string, seasonSlug: string, id: string): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  if (season.status === "locked" || season.archived_at) return { error: "The draft is locked." };
  const db = createAdminClient();
  const { data: mock } = await db
    .from("personal_mocks")
    .select("name")
    .eq("id", id)
    .eq("season_id", season.id)
    .maybeSingle<{ name: string }>();
  const { error } = await db.from("seasons").update({ official_mock_id: null }).eq("id", season.id).eq("official_mock_id", id);
  if (error) return { error: "Couldn't unset it." };
  await logAdminAction(league, user, "official_mock_unset", { seasonId: season.id, detail: { name: mock?.name ?? "" } });
  refresh();
  return {};
}

/** Trusted: an invited person's (or guest's) mock counts fully toward xRank, like a captain's */
export async function setPersonalMockTrusted(
  leagueSlug: string,
  seasonSlug: string,
  id: string,
  trusted: boolean,
): Promise<{ error?: string }> {
  const { league, supabase, user } = await requireLeagueAdmin(leagueSlug);
  const season = await loadSeason(supabase, league.id, seasonSlug);
  const { data: mock } = await createAdminClient()
    .from("personal_mocks")
    .update({ trusted })
    .eq("id", id)
    .eq("season_id", season.id)
    .select("name")
    .maybeSingle<{ name: string }>();
  if (!mock) return { error: "Not found." };
  await logAdminAction(league, user, "mock_trusted", { seasonId: season.id, detail: { name: mock.name, trusted } });
  refresh();
  return {};
}
