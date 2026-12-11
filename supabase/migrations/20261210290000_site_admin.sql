-- Site admins: the people who run RecDraft itself. They can open any league
-- (as an owner would) to help troubleshoot. Emails listed in the
-- SITE_ADMIN_EMAILS setting are synced in with from_settings = true and can't be
-- removed in the app; others are invited from the Site admin dashboard.
create table site_admins (
  email text primary key check (email = lower(email)),
  from_settings boolean not null default false,
  added_by text,
  created_at timestamptz not null default now()
);
alter table site_admins enable row level security; -- server only

create function is_site_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from site_admins where email = lower(auth.jwt() ->> 'email'));
$$;

-- Site admins pass every league admin/owner check
create or replace function is_league_admin(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_admins where league_id = p_league and user_id = auth.uid())
      or is_site_admin();
$$;

create or replace function is_league_owner(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_admins where league_id = p_league and user_id = auth.uid() and role = 'owner')
      or is_site_admin();
$$;

-- What site admins did in leagues that aren't theirs
create table site_admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  email text not null,
  league_id uuid references leagues on delete set null,
  league_name text,
  action text not null, -- 'opened' or 'changed'
  path text
);
create index site_admin_log_at on site_admin_log (at desc);
alter table site_admin_log enable row level security; -- server only

-- Contact form messages, read in the Site admin inbox
create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  topic text not null,
  name text,
  email text not null,
  league text,
  page text,
  message text not null,
  user_id uuid references auth.users on delete set null,
  sender_key text, -- hashed IP, for rate limiting
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_at timestamptz,
  resolved_by text
);
create index contact_messages_open on contact_messages (status, created_at desc);
alter table contact_messages enable row level security; -- server only
