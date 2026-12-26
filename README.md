# RecDraft

Live draft boards for rec leagues: captain picks, snake or linear drafts, any sport.

See [SPEC.md](SPEC.md) for the full feature spec and [TODO.md](TODO.md) for the running to-do list. Rules for working on the code are in [AGENTS.md](AGENTS.md).

## Project layout

| Path | What's there |
|---|---|
| `src/lib/draft/` | The draft engine: pick order, locked captain rounds, position limits, setup checks, trades. Pure TypeScript, no database code, fully unit-tested |
| `supabase/migrations/` | Database schema and row-level security |
| `src/app/` | Next.js pages |

## Getting started

1. Install dependencies: `npm install`
2. Create a Supabase project, then copy `.env.example` to `.env.local` and fill in the keys.
3. Apply the schema: `npx supabase link` then `npx supabase db push`
   (or paste the migration file into the Supabase SQL editor).
4. Run it: `npm run dev`

## Email and login setup (Supabase dashboard)

**1. URL configuration:** Authentication → URL Configuration

- Site URL: `http://localhost:3000` (your real domain once deployed)
- Redirect URLs: add `http://localhost:3000/**`

**2. Email templates:** Authentication → Emails → Templates (editable once custom
SMTP is on). Paste each file from `supabase/email-templates/` into its template, and
set the subject from the comment at the top of the file:

| Template | File |
|---|---|
| Confirm signup | `confirm-signup.html` |
| Invite user | `invite.html` |
| Magic link | `magic-link.html` |
| Change email address | `change-email.html` |
| Reset password | `reset-password.html` |
| Reauthentication | `reauthentication.html` (a code, no link) |

Their links go to `/auth/confirm`, which logs the right person in on the server. That
makes links work on any device, and opening one switches accounts if someone else
was logged in. (Supabase's default links log in only in the browser, which RecDraft
never sees, so whoever was already logged in stays logged in.)

**3. Custom SMTP (needed to email anyone):** Supabase's built-in email only
delivers to members of your Supabase organization and is capped at a few emails an
hour. To invite admins and send captains their links, connect an email provider
(e.g. Resend, Brevo) under Authentication → SMTP Settings.

Invites still work without email: an invited address is added as an admin the
first time that person logs in with it, once Supabase shows the address as confirmed.

## Site admin (you, running the site)

Add your email to `.env.local` (and to the hosting settings once deployed), then
restart the server:

```
SITE_ADMIN_EMAILS=you@example.com
```

Several emails can be separated by commas. Log in as usual: a **Site admin** link
appears on Your leagues, going to `/system`. From there you can see every league,
open any of them as an owner would (a purple banner shows, and it's logged), read
contact-form messages, and invite more site admins. People in the setting can't be
removed from inside the app.

Haven't set a password yet? Log in with a login link, then go to **Account**.

## Testing on your phone (same Wi-Fi)

1. `npm run dev:lan`
2. Find your computer's local IP: on Windows run `ipconfig` and look for **IPv4 Address**
   (e.g. `192.168.1.20`); on a Mac, System Settings → Wi-Fi → Details.
3. On your phone, open `http://192.168.1.20:3000` (your IP).
4. If Windows asks whether to allow Node.js on networks, allow it on **Private networks**.

## Scripts

- `npm test`: all unit tests
- `npm run typecheck`, `npm run lint`, `npm run build`
