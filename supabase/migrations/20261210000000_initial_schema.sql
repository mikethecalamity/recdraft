-- RecDraft initial schema
-- Hierarchy: league -> season -> teams / picks / trades. Players belong to a league
-- and are reused across seasons via season_players.
--
-- Write model: public and captain clients only READ through RLS. Every write that
-- needs draft rules (picks, trades, setup) goes through server actions that validate
-- with src/lib/draft and use the service role. Admin-only edits of plain data
-- (league settings, players, fields) are allowed directly through RLS.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type draft_format as enum ('snake', 'linear');
create type player_count_mode as enum ('exact', 'at_least');
create type draft_order_mode as enum ('shuffle', 'fixed');
create type custom_field_type as enum ('number', 'text', 'choice');
create type season_status as enum ('setup', 'drafting', 'complete', 'locked');
create type trade_status as enum ('proposed', 'accepted', 'approved', 'rejected', 'cancelled');

-- ---------------------------------------------------------------------------
-- Leagues
-- ---------------------------------------------------------------------------
create table leagues (
  id uuid primary key default gen_random_uuid(),
  -- Unique across the whole system; used in public URLs (/<slug>/<season-slug>)
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  -- Default settings. New seasons copy these (or the previous season's values).
  rounds int not null default 7 check (rounds between 1 and 30),
  format draft_format not null default 'snake',
  reverse_final_round boolean not null default false,
  captain_on_team boolean not null default true,
  count_mode player_count_mode not null default 'exact',
  order_mode draft_order_mode not null default 'shuffle',
  positions_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table league_admins (
  league_id uuid not null references leagues on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (league_id, user_id)
);

create table positions (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues on delete cascade,
  name text not null,
  color text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- Default exact count per roster; seasons copy into season_position_limits
  roster_count int not null default 0 check (roster_count >= 0),
  sort_order int not null default 0,
  unique (league_id, name)
);

create table custom_fields (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues on delete cascade,
  name text not null,
  type custom_field_type not null,
  options text[] not null default '{}', -- only for 'choice'
  sort_order int not null default 0,
  unique (league_id, name),
  check (type = 'choice' or cardinality(options) = 0)
);

-- ---------------------------------------------------------------------------
-- Players (league-level, reused across seasons)
-- ---------------------------------------------------------------------------
create table players (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues on delete cascade,
  -- Created once from the name, stays fixed, admin-editable. Matches CSV imports.
  slug citext not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  first_name text not null,
  last_name text not null default '',
  photo_path text, -- Supabase Storage path
  -- { "<custom_field_id>": value } where value is a number or string
  field_values jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (league_id, slug)
);

-- Kept apart from players so RLS can hide it from the public board.
create table player_contacts (
  player_id uuid primary key references players on delete cascade,
  phone text,
  email citext
);

-- ---------------------------------------------------------------------------
-- Seasons
-- ---------------------------------------------------------------------------
create table seasons (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues on delete cascade,
  slug citext not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  -- Seasons imported from history only (no draft run in the app)
  is_historical boolean not null default false,
  status season_status not null default 'setup',
  -- Settings (copied on creation, then overridable)
  rounds int not null check (rounds between 1 and 30),
  format draft_format not null,
  reverse_final_round boolean not null,
  captain_on_team boolean not null,
  count_mode player_count_mode not null,
  order_mode draft_order_mode not null,
  positions_enabled boolean not null,
  starts_on date, -- orders seasons in the history grid
  draft_started_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (league_id, slug)
);

create table season_position_limits (
  season_id uuid not null references seasons on delete cascade,
  position_id uuid not null references positions on delete cascade,
  roster_count int not null check (roster_count >= 0),
  primary key (season_id, position_id)
);

-- Which players are in a season, and their position that season.
create table season_players (
  season_id uuid not null references seasons on delete cascade,
  player_id uuid not null references players on delete cascade,
  position_id uuid references positions on delete set null,
  primary key (season_id, player_id)
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  name text not null,
  captain_player_id uuid not null references players,
  -- Round the captain fills on their own roster (when captain_on_team)
  captain_round int check (captain_round >= 1),
  -- 1-based draft slot, set when the draft starts
  draft_slot int check (draft_slot >= 1),
  unique (season_id, captain_player_id),
  unique (season_id, draft_slot)
);

-- A player auto-linked to a captain (e.g. significant other) with a locked round.
create table package_deals (
  team_id uuid not null references teams on delete cascade,
  player_id uuid not null references players on delete cascade,
  round int not null check (round >= 1),
  primary key (team_id, player_id)
);

create table picks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  -- Team that drafted the player (the board and draft history use this)
  team_id uuid not null references teams on delete cascade,
  round int not null check (round >= 1),
  overall int not null check (overall >= 1),
  player_id uuid not null references players,
  -- Team the player is on now; differs from team_id after a trade
  current_team_id uuid not null references teams on delete cascade,
  is_locked boolean not null default false, -- captain / package deal
  made_by uuid references auth.users,
  made_at timestamptz not null default now(),
  -- These make double-picks impossible even under races
  unique (season_id, player_id),
  unique (season_id, team_id, round),
  unique (season_id, overall)
);

create table priority_lists (
  team_id uuid not null references teams on delete cascade,
  player_id uuid not null references players on delete cascade,
  rank int not null check (rank >= 1),
  primary key (team_id, player_id),
  unique (team_id, rank) deferrable initially deferred
);

-- Round/pick per season for the player history grid. Filled from CSV imports and
-- from picks when a season is locked.
create table draft_history (
  player_id uuid not null references players on delete cascade,
  season_id uuid not null references seasons on delete cascade,
  round int check (round >= 1),
  overall int check (overall >= 1),
  position_id uuid references positions on delete set null,
  team_name text,
  primary key (player_id, season_id)
);

create table trades (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  from_team_id uuid not null references teams on delete cascade,
  to_team_id uuid not null references teams on delete cascade,
  status trade_status not null default 'proposed',
  created_at timestamptz not null default now(),
  check (from_team_id <> to_team_id)
);

create table trade_players (
  trade_id uuid not null references trades on delete cascade,
  player_id uuid not null references players,
  from_team_id uuid not null references teams,
  primary key (trade_id, player_id)
);

create index on season_players (player_id);
create index on teams (season_id);
create index on picks (season_id, overall);
create index on draft_history (season_id);
create index on trades (season_id);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create function is_league_admin(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from league_admins where league_id = p_league and user_id = auth.uid()
  );
$$;

-- Captains sign in by magic link; they're matched by their contact email.
create function is_league_captain(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from teams t
    join seasons s on s.id = t.season_id
    join player_contacts c on c.player_id = t.captain_player_id
    where s.league_id = p_league
      and s.status <> 'locked'
      and c.email is not null
      and c.email = (auth.jwt() ->> 'email')::citext
  );
$$;

create function season_league(p_season uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select league_id from seasons where id = p_season;
$$;

create function team_league(p_team uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select s.league_id from teams t join seasons s on s.id = t.season_id where t.id = p_team;
$$;

create function is_team_captain(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from teams t
    join player_contacts c on c.player_id = t.captain_player_id
    where t.id = p_team
      and c.email is not null
      and c.email = (auth.jwt() ->> 'email')::citext
  );
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table leagues enable row level security;
alter table league_admins enable row level security;
alter table positions enable row level security;
alter table custom_fields enable row level security;
alter table players enable row level security;
alter table player_contacts enable row level security;
alter table seasons enable row level security;
alter table season_position_limits enable row level security;
alter table season_players enable row level security;
alter table teams enable row level security;
alter table package_deals enable row level security;
alter table picks enable row level security;
alter table priority_lists enable row level security;
alter table draft_history enable row level security;
alter table trades enable row level security;
alter table trade_players enable row level security;

-- Public board data: anyone can read
create policy "public read" on leagues for select using (true);
create policy "public read" on positions for select using (true);
create policy "public read" on custom_fields for select using (true);
create policy "public read" on players for select using (true);
create policy "public read" on seasons for select using (true);
create policy "public read" on season_position_limits for select using (true);
create policy "public read" on season_players for select using (true);
create policy "public read" on teams for select using (true);
create policy "public read" on package_deals for select using (true);
create policy "public read" on picks for select using (true);
create policy "public read" on draft_history for select using (true);

-- Admins manage plain league data directly
create policy "admin write" on leagues for update
  using (is_league_admin(id)) with check (is_league_admin(id));
create policy "admin read" on league_admins for select using (is_league_admin(league_id));
create policy "admin write" on positions for all
  using (is_league_admin(league_id)) with check (is_league_admin(league_id));
create policy "admin write" on custom_fields for all
  using (is_league_admin(league_id)) with check (is_league_admin(league_id));
create policy "admin write" on players for all
  using (is_league_admin(league_id)) with check (is_league_admin(league_id));
create policy "admin write" on draft_history for all
  using (is_league_admin(season_league(season_id)))
  with check (is_league_admin(season_league(season_id)));

-- Contact info: admins and this league's captains only. Never public.
create policy "admin or captain read" on player_contacts for select using (
  is_league_admin((select league_id from players p where p.id = player_id))
  or is_league_captain((select league_id from players p where p.id = player_id))
);
create policy "admin write" on player_contacts for all
  using (is_league_admin((select league_id from players p where p.id = player_id)))
  with check (is_league_admin((select league_id from players p where p.id = player_id)));

-- Priority lists: private to the team's captain (and admins)
create policy "captain manage" on priority_lists for all
  using (is_team_captain(team_id) or is_league_admin(team_league(team_id)))
  with check (is_team_captain(team_id) or is_league_admin(team_league(team_id)));

-- Trades: visible to this league's captains and admins
create policy "captain or admin read" on trades for select using (
  is_league_admin(season_league(season_id)) or is_league_captain(season_league(season_id))
);
create policy "captain or admin read" on trade_players for select using (
  exists (
    select 1 from trades t where t.id = trade_id and (
      is_league_admin(season_league(t.season_id)) or is_league_captain(season_league(t.season_id))
    )
  )
);

-- seasons, season_players, teams, package_deals, picks, trades writes:
-- service role only (server actions validate with the draft engine first).

-- ---------------------------------------------------------------------------
-- Realtime: the public board subscribes to picks and team changes
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table picks, teams, seasons;
