-- Personal mock drafts for people who aren't captains: invited by an admin (a link like a
-- captain's, /p/<token>), or an admin's own. Each holds its own mock; server only.
create table personal_mocks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  token text not null unique,
  kind text not null check (kind in ('guest', 'admin')),
  player_id uuid references players on delete set null,
  user_id uuid references auth.users on delete cascade,
  name text not null,
  email text,
  phone text,
  team_order uuid[] not null default '{}',
  picks jsonb not null default '[]',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users on delete set null,
  updated_at timestamptz
);
create unique index personal_mocks_admin on personal_mocks (season_id, user_id) where kind = 'admin';
create index personal_mocks_season on personal_mocks (season_id);
alter table personal_mocks enable row level security;
