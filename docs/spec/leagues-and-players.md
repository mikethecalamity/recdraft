# Leagues and players

Part of the [product spec](../../SPEC.md).

## League settings

Settings pages save themselves: switches and choices save right away, typed boxes when
you click away or press Enter, with a Saving… / Saved pill.

- League name, optional homepage link (shown on boards), logo
- **Default sort:** first name (default) or last name, used everywhere players are listed
- **Show player photos on draft boards** (off shows initials)
- **Private league:** only its admins can see the league and its players
- Youth mode and Auto-draft: shown as "Coming soon"

New seasons start from these defaults, and each season can override them:

- **Teams** (one per captain) and **rounds** (= roster size)
- **Draft format:** snake or linear
- **Reverse the final round**
- **Captains play on their own team** (fill a roster spot in a round set per season) or only coach
- **Players per season:** exactly enough to fill every team, or at least enough (extras undrafted)
- **Draft order:** shuffle on start (reshuffle until the first pick) or set manually
- **Positions** (optional): name, color and exact count per team (blank = any)
- **Player info fields:** number, short text or choice list; shown on player cards and usable as filters
- **Sponsors:** logo + optional link, shown at the bottom of the league page and boards; a
  season can use its own list

## Players

- Belong to the league; active/inactive (only active players go on new seasons)
- Addressed by id (`/bvla/admin/players/<id>`); a **slug** (from the name, editable) matches CSV imports
- **Contact info:** phone and optional email; one email and one phone per player per league.
  Only admins and (after lock) the season's captains see it; never public. League settings choose whose captains
  see (everyone in the season, the default, or only their own team) and which kind (phone, email or both)
- **Photos:** upload, paste or bulk import (files or a .zip, matched by file name). Non-square
  photos are positioned in a circle (drag, slider or scroll wheel). The original is kept, so the
  ✎ on a photo re-positions it later. Click a photo to see it bigger
- **Players table:** bulk editing, search (counts follow the search), Active/Inactive/All,
  bulk mark active/inactive (only the change that applies)
- **CSV import/export:** preview of every change (approve each), "is this a new person?" questions
- **Duplicates:** likely duplicates (names, nicknames, same email/phone) show in **Merge & fix**;
  merge one into another (seasons, picks, history move over) or mark them different people
- **History:** every season they played (Season · R2 (#18) · Team · Captain), ★ when captain,
  🏆 icon when their team won, 🔗 with package-deal partners

## Messages

- **Email** through Resend from `mail.recdraft.app`; league emails come "from" the league
  ("BVLA via RecDraft"). Login/reset emails go through Supabase's SMTP (Resend)
- **Texting** through Twilio (A2P 10DLC, approved): captain links and mock-draft links. Opt-in
  terms on `/sms`; STOP/START handled by Twilio
- Admins see a yellow banner when email or texting can't send; site admins can Test connection

## Home and site pages

- Home: Find your league, Join draft (captains), Admin
- Footer: About, Contact, Report a problem, Terms, Privacy; contact messages go to the site
  admin inbox and are emailed to site admins
- Light/dark theme: a sun and a moon in the footer; follows the device until one is picked
- Open pages notice a new deploy and reload (or ask first if something was typed); imports and
  bulk photos keep their work through it
