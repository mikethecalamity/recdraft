"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

/** Sets or changes the signed-in user's password. */
export async function setPassword(_: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (/different from the old/i.test(error.message)) return { error: "That's already your password." };
    if (/reauthenticat/i.test(error.message)) return { error: "For security, log out and back in, then set your password right away." };
    if (/weak|pwned|leaked/i.test(error.message)) return { error: "That password is too easy to guess. Try a longer one." };
    return { error: error.message };
  }
  // From a "Forgot password" email: log out and back to the login page to use the new password
  if (formData.get("reset") === "1") {
    const email = (await supabase.auth.getUser()).data.user?.email ?? "";
    await supabase.auth.signOut();
    redirect(`/admin/login?reset=done&email=${encodeURIComponent(email)}`);
  }
  // Just accepted an admin invite: on to the league's admin home
  const league = String(formData.get("league") ?? "");
  if (league === "admin") redirect("/admin"); // approved to start a league
  if (/^[a-z0-9-]+$/.test(league)) redirect(`/${league}/admin`);
  return { message: "Password saved. You can now log in with your email and password." };
}
