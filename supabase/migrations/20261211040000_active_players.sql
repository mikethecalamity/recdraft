-- Players are active or inactive. Only active players can be checked into a season
-- (inactive ones already on a season stay). Placeholder players made by a past-season
-- import start inactive (the app sets that right after the import).
alter table players add column is_active boolean not null default true;

-- Copying a roster into a new season only brings active players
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
    join players p on p.id = sp.player_id and p.is_active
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
