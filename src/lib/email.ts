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
  /** Where replies go, when not the sender */
  replyTo?: string;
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
      body: JSON.stringify({
        from: email.from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      }),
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
export function captainLinkEmail(p: { firstName: string; league: string; season: string; link: string }) {
  const hi = p.firstName ? `Hi ${p.firstName}!` : "Hi!";
  const text = `${hi}

You're a captain in the ${p.league} ${p.season} draft. This is your personal link: it logs you in and opens the draft board. Use the same link before the draft (to set up your list), on draft day, and afterwards to look back.

${p.link}

Keep it to yourself, since anyone with it can draft for your team.`;
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717">
  <p style="font-size:22px;font-weight:800;margin:0 0 24px">${escape(p.league)}</p>
  <h1 style="font-size:20px;margin:0 0 12px">${escape(hi)} You're a captain in the ${escape(p.season)} draft</h1>
  <p style="font-size:15px;line-height:1.5;margin:0 0 24px">This is your personal link. It logs you in and opens the draft board. Use the same link before the draft to set up your list, on draft day to pick, and afterwards to look back.</p>
  <p style="margin:0 0 24px"><a href="${escape(p.link)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Open the draft board</a></p>
  <p style="font-size:13px;line-height:1.5;color:#737373;margin:0">Keep this email to yourself: anyone with the link can draft for your team. Sent by RecDraft for ${escape(p.league)}.</p>
</div>`;
  return { subject: `Your captain link: ${p.league} ${p.season} draft`, html, text };
}

/** Someone's been asked to make a league's mock draft. */
export function mockLinkEmail(p: { name: string; league: string; season: string; link: string }) {
  const hi = p.name ? `Hi ${p.name}!` : "Hi!";
  const text = `${hi}

You've been asked to make the mock draft for the ${p.league} ${p.season} draft. Put the players where you think they'll go; everyone sees it on the draft board. You can change it any time until the real draft starts.

${p.link}`;
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#171717">
  <p style="font-size:22px;font-weight:800;margin:0 0 24px">${escape(p.league)}</p>
  <h1 style="font-size:20px;margin:0 0 12px">${escape(hi)} Make the ${escape(p.season)} mock draft</h1>
  <p style="font-size:15px;line-height:1.5;margin:0 0 24px">You've been asked to make the mock draft: put the players where you think they'll go, and everyone sees it on the draft board. You can change it any time until the real draft starts.</p>
  <p style="margin:0 0 24px"><a href="${escape(p.link)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">Make the mock draft</a></p>
  <p style="font-size:13px;line-height:1.5;color:#737373;margin:0">Anyone with this link can edit the mock draft, so keep it to yourself. Sent by RecDraft for ${escape(p.league)}.</p>
</div>`;
  return { subject: `Make the mock draft: ${p.league} ${p.season}`, html, text };
}

/** Tells a site admin about a new Contact / Report a problem / Request access message. */
export function contactAlertEmail(p: {
  topic: string;
  name: string | null;
  email: string;
  league: string | null;
  page: string | null;
  message: string;
  inboxLink: string;
}) {
  const who = p.name ? `${p.name} (${p.email})` : p.email;
  const lines = [["From", who], ["About", p.topic], ...(p.league ? [["League", p.league]] : []), ...(p.page ? [["Page", p.page]] : [])];
  const subject = `RecDraft: ${p.topic} from ${p.name || p.email}`.slice(0, 150);
  const text = `${lines.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${p.message}\n\nReply to this email to answer them, or see all messages: ${p.inboxLink}`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#111">
<table style="border-collapse:collapse;margin-bottom:12px">${lines
    .map(([k, v]) => `<tr><td style="color:#666;padding:2px 12px 2px 0">${escape(k)}</td><td>${escape(v)}</td></tr>`)
    .join("")}</table>
<div style="white-space:pre-wrap;border-left:3px solid #10b981;padding:4px 12px;margin:0 0 16px">${escape(p.message)}</div>
<p style="color:#666;font-size:13px">Reply to this email to answer them, or <a href="${escape(p.inboxLink)}">see all messages</a>.</p>
</div>`;
  return { subject, text, html };
}
