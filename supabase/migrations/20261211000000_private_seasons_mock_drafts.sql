-- Private seasons: new seasons start private (only league admins see them)
-- until an admin makes them public. Existing and imported seasons stay public.
alter table seasons add column is_private boolean not null default false;

create or replace function season_visible(p_season uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from seasons s where s.id = p_season and (not s.is_private or is_league_admin(s.league_id)));
$$;

drop policy "public read" on seasons;
create policy "public read" on seasons for select using (not is_private or is_league_admin(league_id));
drop policy "public read" on season_position_limits;
create policy "public read" on season_position_limits for select using (season_visible(season_id));
drop policy "public read" on season_players;
create policy "public read" on season_players for select using (season_visible(season_id));
drop policy "public read" on teams;
create policy "public read" on teams for select using (season_visible(season_id));
drop policy "public read" on picks;
create policy "public read" on picks for select using (season_visible(season_id));
drop policy "public read" on package_deals;
create policy "public read" on package_deals for select using (
  season_visible((select t.season_id from teams t where t.id = team_id))
);
drop policy "public read" on season_links;
create policy "public read" on season_links for select using (season_visible(season_id));

-- Mock drafts. team_id null = the league admins' mock (one per season, shown
-- to everyone on the board once saved). Later: one per captain's team, private.
-- Picks are stored by spot (team + round), so a new draft order doesn't scramble them.
create table mock_drafts (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  team_id uuid references teams on delete cascade,
  team_order uuid[] not null,
  -- [{ "teamId": uuid, "round": int, "playerId": uuid }], captains/package deals not included
  picks jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
create unique index mock_drafts_league on mock_drafts (season_id) where team_id is null;
create unique index mock_drafts_team on mock_drafts (season_id, team_id) where team_id is not null;
alter table mock_drafts enable row level security;

create policy "read" on mock_drafts for select using (
  (team_id is null and season_visible(season_id))
  or is_league_admin((select s.league_id from seasons s where s.id = season_id))
  or (team_id is not null and is_team_captain(team_id))
);
create policy "admin write" on mock_drafts for all
  using (team_id is null and is_league_admin((select s.league_id from seasons s where s.id = season_id)))
  with check (team_id is null and is_league_admin((select s.league_id from seasons s where s.id = season_id)));

alter publication supabase_realtime add table mock_drafts;
