"use server";

import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireLeagueAdmin } from "@/lib/auth";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminRole, FormState } from "@/lib/types";

/** Owner check that returns an error message instead of throwing. */
async function asOwner(slug: string) {
  const admin = await requireLeagueAdmin(slug);
  return admin.role === "owner" ? admin : null;
}
const NOT_OWNER = { error: "Only league owners can manage admins." };

async function ownerCount(leagueId: string): Promise<number> {
  const { count } = await createAdminClient()
    .from("league_admins")
    .select("user_id", { count: "exact", head: true })
    .eq("league_id", leagueId)
    .eq("role", "owner");
  return count ?? 0;
}

/**
 * Emails an invite: a Supabase invite for new people, a login link for people
 * who already have an account. Either way the link lands on the league.
 */
async function sendInviteEmail(email: string, leagueSlug: string): Promise<string | null> {
  const origin = (await headers()).get("origin") ?? "";
  const redirectTo = `${origin}/${leagueSlug}/admin`;
  // New people land on their account page first to set a password, then go on to the league
  const { error } = await createAdminClient().auth.admin.inviteUserByEmail(email, {
    redirectTo: `${origin}/account?welcome=${encodeURIComponent(leagueSlug)}`,
  });
  if (!error) return null;
  if (error.code === "email_exists" || /already.*registered/i.test(error.message)) {
    const { error: linkError } = await createStatelessClient(supabaseUrl(), supabasePublishableKey(), {
      auth: { persistSession: false },
    }).auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
    return linkError ? linkError.message : null;
  }
  return error.message;
}

function emailProblem(message: string): string {
  return /rate limit/i.test(message)
    ? "Too many emails were sent in the last hour"
    : /not authorized/i.test(message)
      ? "Supabase's built-in email only sends to your Supabase team. Set up custom SMTP to email anyone"
      : message;
}

/** The account with this email, if there is one (looks through every account). */
async function accountByEmail(email: string): Promise<{ id: string } | null> {
  const db = createAdminClient();
  for (let page = 1; page <= 20; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    const found = data?.users.find((u) => u.email?.toLowerCase() === email);
    if (found) return { id: found.id };
    if (!data || data.users.length < 1000) return null;
  }
  return null;
}

/**
 * Adds an admin or owner. Someone who already has a RecDraft account is added right
 * away (and emailed a login link); anyone else gets an invite that adds them when
 * they sign up or log in with that email.
 */
export async function inviteAdmin(slug: string, _: FormState, formData: FormData): Promise<FormState> {
  const owner = await asOwner(slug);
  if (!owner) return NOT_OWNER;
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email." };
  const role: AdminRole = formData.get("role") === "owner" ? "owner" : "admin";
  const label = role === "owner" ? "an owner" : "an admin";

  const db = createAdminClient();
  const account = await accountByEmail(email);
  if (account) {
    const { data: existing } = await db
      .from("league_admins")
      .select("role")
      .eq("league_id", owner.league.id)
      .eq("user_id", account.id)
      .maybeSingle<{ role: AdminRole }>();
    if (existing) {
      return { error: `They're already ${existing.role === "owner" ? "an owner" : "an admin"} here. Change their role in the list above.` };
    }
    const { error } = await db.from("league_admins").insert({ league_id: owner.league.id, user_id: account.id, role });
    if (error) return { error: "Couldn't add them." };
    await db.from("league_invites").delete().eq("league_id", owner.league.id).eq("email", email);
    const emailError = await sendInviteEmail(email, owner.league.slug);
    refresh();
    return emailError
      ? { message: `Added ${email} as ${label}. (The heads-up email didn't send: ${emailProblem(emailError)}.)` }
      : { message: `Added ${email} as ${label} and emailed them a link.` };
  }

  const { error } = await db.from("league_invites").upsert({ league_id: owner.league.id, email, role, invited_by: owner.user.id });
  if (error) return { error: "Couldn't save the invite." };

  const emailError = await sendInviteEmail(email, owner.league.slug);
  refresh();
  if (emailError) {
    return {
      error: `Invite saved, but the email didn't send (${emailProblem(emailError)}). They'll still be added when they sign up or log in with ${email}.`,
    };
  }
  return { message: `Invite sent to ${email}. They'll be ${label} once they sign up.` };
}

export async function resendInvite(slug: string, email: string): Promise<{ error?: string; message?: string }> {
  const owner = await asOwner(slug);
  if (!owner) return NOT_OWNER;
  const emailError = await sendInviteEmail(email, owner.league.slug);
  return emailError ? { error: emailProblem(emailError) } : { message: "Sent." };
}

export async function cancelInvite(slug: string, email: string): Promise<{ error?: string }> {
  const owner = await asOwner(slug);
  if (!owner) return NOT_OWNER;
  await createAdminClient().from("league_invites").delete().eq("league_id", owner.league.id).eq("email", email);
  refresh();
  return {};
}

export async function setAdminRole(slug: string, userId: string, role: AdminRole): Promise<{ error?: string }> {
  const owner = await asOwner(slug);
  if (!owner) return NOT_OWNER;
  if (role !== "owner" && role !== "admin") return { error: "Unknown role." };
  if (role === "admin" && (await ownerCount(owner.league.id)) <= 1) {
    const { data } = await createAdminClient()
      .from("league_admins")
      .select("role")
      .eq("league_id", owner.league.id)
      .eq("user_id", userId)
      .single<{ role: AdminRole }>();
    if (data?.role === "owner") return { error: "A league needs at least one owner. Make someone else an owner first." };
  }
  const { error } = await createAdminClient().from("league_admins").update({ role }).eq("league_id", owner.league.id).eq("user_id", userId);
  if (error) return { error: "Couldn't change their role." };
  refresh();
  return {};
}

export async function removeAdmin(slug: string, userId: string): Promise<{ error?: string }> {
  const owner = await asOwner(slug);
  if (!owner) return NOT_OWNER;
  const db = createAdminClient();
  const { data: target } = await db
    .from("league_admins")
    .select("role")
    .eq("league_id", owner.league.id)
    .eq("user_id", userId)
    .maybeSingle<{ role: AdminRole }>();
  if (!target) return { error: "They're not an admin of this league." };
  if (target.role === "owner" && (await ownerCount(owner.league.id)) <= 1) {
    return { error: "A league needs at least one owner. Make someone else an owner first." };
  }
  const { error } = await db.from("league_admins").delete().eq("league_id", owner.league.id).eq("user_id", userId);
  if (error) return { error: "Couldn't remove them." };
  if (userId === owner.user.id) redirect("/admin"); // removed yourself
  refresh();
  return {};
}

/** "Also a player": links your admin login to your own player record (or unlinks with ""). */
export async function setMyPlayer(slug: string, playerId: string): Promise<{ error?: string }> {
  const { league, user, supabase, siteAdmin } = await requireLeagueAdmin(slug);
  if (siteAdmin) return { error: "You're not an admin of this league." };
  if (playerId) {
    const { data: player } = await supabase.from("players").select("id").eq("id", playerId).eq("league_id", league.id).maybeSingle();
    if (!player) return { error: "Player not found." };
  }
  const { error } = await createAdminClient()
    .from("league_admins")
    .update({ player_id: playerId || null })
    .eq("league_id", league.id)
    .eq("user_id", user.id);
  if (error) return { error: "Couldn't save that." };
  refresh();
  return {};
}
