-- Two-step login for invited site admins: a 6-digit code (emailed for now) after each login.
-- Only a hash is kept. Server only.
create table site_admin_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  code_hash text not null,
  channel text not null check (channel in ('email', 'sms')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz
);
create index site_admin_codes_user on site_admin_codes (user_id, created_at desc);
alter table site_admin_codes enable row level security;

-- Invited site admins pass the database's site admin checks only within 24 hours of logging in
-- and after entering a code since that login; the founder always does
create or replace function is_site_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from site_admins
    where email = lower(auth.jwt() ->> 'email')
      and (
        from_settings
        or (phone is not null
            and exists (
              select 1 from auth.users u
              join site_admin_codes c on c.user_id = u.id
              where u.id = auth.uid()
                and u.last_sign_in_at > now() - interval '24 hours'
                and c.used_at >= u.last_sign_in_at
            ))
      )
  );
$$;
