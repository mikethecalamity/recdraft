"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { slugify } from "@/lib/draft";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

/** League slugs that would clash with the app's own pages at /<slug>. */
const RESERVED_SLUGS = new Set(["admin", "auth", "api", "join", "board", "login", "signup", "settings", "app", "about"]);
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return {
      error: error.message.includes("Email not confirmed")
        ? "Check your inbox and click the confirmation link first."
        : "That email and password don't match.",
    };
  }
  redirect("/admin");
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email) return { error: "Enter your email." };
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback?next=/admin` },
  });
  if (error) return { error: error.message };

  // If email confirmation is turned off in Supabase, we're already signed in.
  if (data.session) redirect("/admin");
  return { message: "Almost done: check your email and click the confirmation link." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function createLeague(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const slug = slugify(String(formData.get("slug") || name));

  if (!name) return { error: "Give your league a name." };
  if (!SLUG_PATTERN.test(slug)) return { error: "The URL can only use lowercase letters, numbers and dashes." };
  if (RESERVED_SLUGS.has(slug)) return { error: `"${slug}" is reserved. Try another URL.` };

  // Leagues have no insert policy for regular users, so create with the secret key
  // after the checks above, then make the creator its admin.
  const db = createAdminClient();
  const { data: taken } = await db.from("leagues").select("id").eq("slug", slug).maybeSingle();
  if (taken) return { error: `recdraft/${slug} is already taken. Try another URL.` };

  const { data: league, error } = await db.from("leagues").insert({ name, slug }).select("id").single();
  if (error) {
    return { error: error.code === "23505" ? `recdraft/${slug} is already taken.` : "Couldn't create the league." };
  }
  const { error: adminError } = await db.from("league_admins").insert({ league_id: league.id, user_id: user.id });
  if (adminError) {
    await db.from("leagues").delete().eq("id", league.id);
    return { error: "Couldn't create the league." };
  }

  redirect(`/admin/${slug}`);
}
