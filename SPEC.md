# RecDraft — Product Spec

Live draft boards for recreational leagues: captain picks, snake or linear drafts, any sport.
Live at https://recdraft.app. Built first for our own volleyball league (`/bvla`), and
designed so other leagues can use it (invite-only beta for now).

This describes the app as it works today. Open work and ideas live in TODO.md.

## Topics

| Topic | What's in it |
|---|---|
| [Leagues and players](docs/spec/leagues-and-players.md) | League settings, players, contact info, photos, email and texting, home and site pages |
| [Seasons and mock drafts](docs/spec/seasons.md) | Setting up a season, roster, captains, package deals, past-season import, mock drafts |
| [The draft](docs/spec/draft.md) | Running a draft, pick rules, timer, the board, locking, trades, champion |
| [Analytics](docs/spec/analytics.md) | What the analytics page counts and how |

## Hierarchy

```
League            (settings, positions, player fields, admins, sponsors, logo)
 └─ Season        (draft settings that override the league's, roster, captains, draft)
     ├─ Team      (one per captain)
     ├─ Pick      (draft board cells)
     ├─ Trade     (after the draft)
     └─ Mock draft (the league's, and each captain's own)
Player            (belongs to a league, reused across seasons)
 ├─ Contact info  (phone, email; stored separately, restricted access)
 ├─ Photo         (the circle, plus the original it was cut from)
 └─ History       (round/pick/team per past season, imported or from locked drafts)
```

## Roles and login

| Role | Login | Can do |
|---|---|---|
| Site admin | Email + password; two founders from `SITE_ADMIN_EMAILS`, more can be invited | Everything, in every league: open any league (logged), add/remove league owners, approve access requests, contact inbox, email/texting status |
| Owner | Email + password (or login link) | Everything an admin can, plus add/remove admins and owners. A league always keeps at least one owner |
| Admin | Email + password (or login link) | Everything in their league: settings, players, seasons, run the draft, undo, edit, lock, crown champions |
| Captain | Permanent captain link (`/c/<token>`), valid until the season is archived; sent by email and/or text | Queue, pick on their turn, rename their team, propose/accept trades, own mock draft, contact info once locked (whose, by league setting) |
| Public | None | Draft boards, player cards (never contact info), league page, analytics, roster images |

- **Invite-only beta:** people request access from the home page; a site admin approves and
  emails an invite. Only approved people, site admins and owners can create leagues.
- **Admins who play:** "Also a player" links an admin's login to their player record, so
  they captain with the same login. It links itself when the login email matches exactly
  one player's email; owners can set it for any admin.
- **Passwords:** "Secure password change" is on (changing a password needs a recent login).
  Forgot password sends a reset email, then returns to the login page.
- League addresses are unique across the site; reserved words (admin, live, analytics…)
  can't be used for leagues or seasons.

## Not built yet

Auto-draft and what happens at 0:00, auction drafts, multiple positions per player, youth mode,
payments. See TODO.md.

## Stack

Next.js 16 (App Router, TypeScript, Tailwind) + Supabase (Postgres with row-level security,
Auth, Realtime, Storage), hosted on Vercel. Pushes to `main` deploy the site and apply database
migrations automatically (Supabase GitHub integration). Email: Resend. Texting: Twilio.

Live drafts: how boards stay fresh, what we learned under load, and the rules for keeping them fast are in
[PERFORMANCE.md](PERFORMANCE.md).
