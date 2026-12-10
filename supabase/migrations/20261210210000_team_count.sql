-- Number of teams is a setting (league default, season override). With the
-- rounds it sets how many players a season needs and caps how many captains.
alter table leagues add column team_count int not null default 8 check (team_count between 2 and 64);
alter table seasons add column team_count int not null default 8 check (team_count between 2 and 64);

-- Existing seasons: use how many captains they already have (at least 2)
update seasons s set team_count = greatest(2, (select count(*) from teams t where t.season_id = s.id))
where exists (select 1 from teams t where t.season_id = s.id);

-- One package deal per team
create unique index package_deals_one_per_team on package_deals (team_id);

-- New seasons copy the team count along with the other settings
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
    select v_id, player_id, position_id from season_players where season_id = p_copy_from;

    for v_team in select * from teams where season_id = p_copy_from loop
      insert into teams (season_id, name, captain_player_id, captain_round)
      values (v_id, v_team.name, v_team.captain_player_id, v_team.captain_round)
      returning id into v_new_team;
      insert into package_deals (team_id, player_id, round)
      select v_new_team, player_id, round from package_deals where team_id = v_team.id;
    end loop;
  end if;

  return v_id;
end;
$$;
