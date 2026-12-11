import "server-only";

/** Where RecDraft's own emails come from (the domain verified in Resend). */
export const EMAIL_DOMAIN = process.env.EMAIL_DOMAIN || "mail.recdraft.app";

/** "BVLA via RecDraft <noreply-bvla@mail.recdraft.app>" */
export function leagueSender(league: { name: string; slug: string }): string {
  const name = `${league.name} via RecDraft`.replace(/["<>]/g, "");
  return `"${name}" <noreply-${league.slug}@${EMAIL_DOMAIN}>`;
}

/**
 * Sends one email through Resend's API (RESEND_API_KEY, a sending-only key).
 * Login and account emails still go through Supabase; this is for league emails.
 */
export async function sendEmail(email: {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Same key within 24 hours = sent once (stops double sends) */
  idempotencyKey?: string;
}): Promise<{ error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { error: "Email isn't set up yet (RESEND_API_KEY is missing)" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(email.idempotencyKey ? { "Idempotency-Key": email.idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: email.from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
    });
    if (res.ok) return {};
    if (res.status === 429) return { error: "Too many emails right now; try again soon" };
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return { error: body?.message ?? `Couldn't send (${res.status})` };
  } catch {
    return { error: "Couldn't reach the email service" };
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A captain's permanent link email. */
export function captainLinkEmail(p: { firstName: string; league: string; season: string; team: string; link: string }) {
  const hi = p.firstName ? `Hi ${p.firstName}!` : "Hi!";
  const text = `${hi}

You're captaining ${p.team} in the ${p.league} ${p.season} draft. This is your personal link: it logs you in and opens the draft board. Use the same link before the draft (to set up your list), on draft day, and afterwards to look back.

${p.link}

Keep it to yourself, since anyone with it can draft for your team.`;
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717">
  <p style="font-size:22px;font-weight:800;margin:0 0 24px">${escape(p.league)}</p>
  <h1 style="font-size:20px;margin:0 0 12px">${escape(hi)} You're captaining ${escape(p.team)}</h1>
  <p style="font-size:15px;line-height:1.5;margin:0 0 24px">This is your personal link for the ${escape(p.season)} draft. It logs you in and opens the draft board. Use the same link before the draft to set up your list, on draft day to pick, and afterwards to look back.</p>
  <p style="margin:0 0 24px"><a href="${escape(p.link)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Open the draft board</a></p>
  <p style="font-size:13px;line-height:1.5;color:#737373;margin:0">Keep this email to yourself: anyone with the link can draft for your team. Sent by RecDraft for ${escape(p.league)}.</p>
</div>`;
  return { subject: `Your captain link: ${p.league} ${p.season} draft`, html, text };
}
