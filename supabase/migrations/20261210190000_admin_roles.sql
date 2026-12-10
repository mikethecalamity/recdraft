-- Admin roles. Owners (the league creator, plus anyone they promote) manage the
-- admin list; admins run the league. Both have full access to league data.
create type admin_role as enum ('owner', 'admin');

alter table league_admins add column role admin_role not null default 'admin';
-- Every existing admin row so far is a league creator
update league_admins set role = 'owner';

-- Invites are tied to an email and claimed the next time that person logs in
-- (magic link, password or new sign-up), so a lost email isn't a dead end.
create table league_invites (
  league_id uuid not null references leagues on delete cascade,
  email citext not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role admin_role not null default 'admin',
  invited_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  primary key (league_id, email)
);

create function is_league_owner(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from league_admins
    where league_id = p_league and user_id = auth.uid() and role = 'owner'
  );
$$;

alter table league_invites enable row level security;
create policy "admin read" on league_invites for select using (is_league_admin(league_id));
-- Changes to admins and invites go through server actions that check for an owner.
