-- Past-season import.

-- The name a player went by in that season's draft (e.g. "Cait Drewes" for the
-- league's Caitlin Drewes). The board shows it; history still links to the player.
alter table season_players add column display_name text;

-- Package deals as player pairs. Past seasons allowed any pair (new seasons use
-- captain package_deals). Stored in both directions for easy lookups.
create table season_links (
  season_id uuid not null references seasons on delete cascade,
  player_id uuid not null references players on delete cascade,
  partner_id uuid not null references players on delete cascade,
  primary key (season_id, player_id),
  check (player_id <> partner_id)
);
alter table season_links enable row level security;
create policy "public read" on season_links for select using (true);

alter table draft_history add column is_captain boolean not null default false;

-- Creates a finished past season from an import, all at once:
-- {
--   "league_id", "name", "slug", "starts_on", "ends_on", "link_url",
--   "settings": { team_count, rounds, format, reverse_final_round, captain_on_team,
--                 count_mode, order_mode, positions_enabled },
--   "limits": [{ "position_id", "roster_count" }],
--   "new_players": [{ "key", "first_name", "last_name", "slug" }],
--   "teams": [{ "index", "name", "slot" }],
--   "rows": [{ "pick", "round", "team_index", "slug" | "new_key", "position_id",
--              "captain", "display_name" }],
--   "links": [[ ref, ref ]]  where ref is { "slug" } or { "new_key" }
-- }
-- Returns the new season's id.
create function import_season(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid := (p ->> 'league_id')::uuid;
  v_season uuid;
  s jsonb := p -> 'settings';
begin
  create temp table _ids (ref text primary key, id uuid not null) on commit drop;

  -- Placeholder players for names the league didn't have
  with ins as (
    insert into players (league_id, slug, first_name, last_name)
    select v_league, np ->> 'slug', np ->> 'first_name', coalesce(np ->> 'last_name', '')
    from jsonb_array_elements(coalesce(p -> 'new_players', '[]')) np
    returning id, slug
  )
  insert into _ids select 'new:' || (np ->> 'key'), ins.id
  from jsonb_array_elements(coalesce(p -> 'new_players', '[]')) np join ins on ins.slug = np ->> 'slug';

  insert into _ids
  select 'slug:' || slug, id from players
  where league_id = v_league
    and slug in (select r ->> 'slug' from jsonb_array_elements(p -> 'rows') r where r ? 'slug')
  on conflict do nothing;

  if exists (
    select 1 from jsonb_array_elements(p -> 'rows') r
    where not exists (
      select 1 from _ids where ref = case when r ? 'slug' then 'slug:' || (r ->> 'slug') else 'new:' || (r ->> 'new_key') end
    )
  ) then
    raise exception 'A player in the import could not be found' using errcode = 'P0001';
  end if;

  insert into seasons (league_id, name, slug, starts_on, ends_on, link_url, is_historical, status, locked_at,
                       team_count, rounds, format, reverse_final_round, captain_on_team, count_mode, order_mode, positions_enabled)
  values (v_league, p ->> 'name', p ->> 'slug', (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, p ->> 'link_url', true, 'locked', now(),
          (s ->> 'team_count')::int, (s ->> 'rounds')::int, (s ->> 'format')::draft_format, (s ->> 'reverse_final_round')::boolean,
          (s ->> 'captain_on_team')::boolean, (s ->> 'count_mode')::player_count_mode, (s ->> 'order_mode')::draft_order_mode,
          (s ->> 'positions_enabled')::boolean)
  returning id into v_season;

  insert into season_position_limits (season_id, position_id, roster_count)
  select v_season, (l ->> 'position_id')::uuid, (l ->> 'roster_count')::int
  from jsonb_array_elements(coalesce(p -> 'limits', '[]')) l;

  -- Rows with their player ids
  create temp table _rows on commit drop as
  select (r ->> 'pick')::int as pick, (r ->> 'round')::int as round, (r ->> 'team_index')::int as team_index,
         i.id as player_id, nullif(r ->> 'position_id', '')::uuid as position_id,
         coalesce((r ->> 'captain')::boolean, false) as captain, r ->> 'display_name' as display_name
  from jsonb_array_elements(p -> 'rows') r
  join _ids i on i.ref = case when r ? 'slug' then 'slug:' || (r ->> 'slug') else 'new:' || (r ->> 'new_key') end;

  -- Teams, each with its captain and the round they were in
  create temp table _teams on commit drop as
  select (t ->> 'index')::int as team_index, gen_random_uuid() as id, t ->> 'name' as name, (t ->> 'slot')::int as slot
  from jsonb_array_elements(p -> 'teams') t;

  insert into teams (id, season_id, name, captain_player_id, captain_round, draft_slot)
  select t.id, v_season, t.name, c.player_id, c.round, t.slot
  from _teams t join _rows c on c.team_index = t.team_index and c.captain;

  insert into season_players (season_id, player_id, position_id, display_name)
  select v_season, player_id, position_id, display_name from _rows;

  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, is_locked)
  select v_season, t.id, t.id, r.round, r.pick, r.player_id, r.captain
  from _rows r join _teams t on t.team_index = r.team_index;

  insert into draft_history (player_id, season_id, round, overall, position_id, team_name, is_captain)
  select r.player_id, v_season, r.round, r.pick, r.position_id, t.name, r.captain
  from _rows r join _teams t on t.team_index = r.team_index;

  insert into season_links (season_id, player_id, partner_id)
  select v_season, a.id, b.id
  from jsonb_array_elements(coalesce(p -> 'links', '[]')) l
  join _ids a on a.ref = case when l -> 0 ? 'slug' then 'slug:' || (l -> 0 ->> 'slug') else 'new:' || (l -> 0 ->> 'new_key') end
  join _ids b on b.ref = case when l -> 1 ? 'slug' then 'slug:' || (l -> 1 ->> 'slug') else 'new:' || (l -> 1 ->> 'new_key') end
  union all
  select v_season, b.id, a.id
  from jsonb_array_elements(coalesce(p -> 'links', '[]')) l
  join _ids a on a.ref = case when l -> 0 ? 'slug' then 'slug:' || (l -> 0 ->> 'slug') else 'new:' || (l -> 0 ->> 'new_key') end
  join _ids b on b.ref = case when l -> 1 ? 'slug' then 'slug:' || (l -> 1 ->> 'slug') else 'new:' || (l -> 1 ->> 'new_key') end;

  return v_season;
end;
$$;

revoke all on function import_season(jsonb) from public, anon, authenticated;
grant execute on function import_season(jsonb) to service_role;

-- New seasons copied from another only bring players who have both a phone and an
-- email (new seasons require contact info for everyone checked in).
create or replace function create_season(
  p_league uuid,
  p_name text,
  p_slug text,
  p_starts_on date,
  p_ends_on date,
  p_link_url text,
  p_copy_from uuid,
  p_copy_roster boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_team record;
  v_new_team uuid;
begin
  if p_copy_from is not null and not exists (select 1 from seasons where id = p_copy_from and league_id = p_league) then
    raise exception 'The season to copy is not in this league' using errcode = 'P0001';
  end if;

  if p_copy_from is not null then
    insert into seasons (league_id, name, slug, starts_on, ends_on, link_url, team_count, rounds, format, reverse_final_round,
                         captain_on_team, count_mode, order_mode, positions_enabled)
    select p_league, p_name, p_slug, p_starts_on, p_ends_on, p_link_url, team_count, rounds, format, reverse_final_round,
           captain_on_team, count_mode, order_mode, positions_enabled
    from seasons where id = p_copy_from
    returning id into v_id;

    insert into season_position_limits (season_id, position_id, roster_count)
    select v_id, position_id, roster_count from season_position_limits where season_id = p_copy_from;
  else
    insert into seasons (league_id, name, slug, starts_on, ends_on, link_url, team_count, rounds, format, reverse_final_round,
                         captain_on_team, count_mode, order_mode, positions_enabled)
    select p_league, p_name, p_slug, p_starts_on, p_ends_on, p_link_url, team_count, rounds, format, reverse_final_round,
           captain_on_team, count_mode, order_mode, positions_enabled
    from leagues where id = p_league
    returning id into v_id;
  end if;

  insert into season_position_limits (season_id, position_id, roster_count)
  select v_id, id, roster_count from positions where league_id = p_league
  on conflict do nothing;

  if p_copy_from is not null and p_copy_roster then
    insert into season_players (season_id, player_id, position_id)
    select v_id, sp.player_id, sp.position_id
    from season_players sp
    join player_contacts c on c.player_id = sp.player_id
    where sp.season_id = p_copy_from
      and coalesce(trim(c.phone), '') <> '' and coalesce(trim(c.email::text), '') <> '';

    -- Captains and package deals only come along if they're on the new roster
    for v_team in
      select t.* from teams t
      where t.season_id = p_copy_from
        and exists (select 1 from season_players sp where sp.season_id = v_id and sp.player_id = t.captain_player_id)
    loop
      insert into teams (season_id, name, captain_player_id, captain_round)
      values (v_id, v_team.name, v_team.captain_player_id, v_team.captain_round)
      returning id into v_new_team;
      insert into package_deals (team_id, player_id, round)
      select v_new_team, d.player_id, d.round from package_deals d
      where d.team_id = v_team.id
        and exists (select 1 from season_players sp where sp.season_id = v_id and sp.player_id = d.player_id);
    end loop;
  end if;

  return v_id;
end;
$$;
