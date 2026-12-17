-- Copying a season no longer adds the league's position counts for positions the copied season left blank.
-- An imported 7-round season (5 Outside, 2 Setter) used to come back with 3 Middle and 2 Libero added, so the
-- copy couldn't start ("Position counts add up to 12, but there are only 7 rounds").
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

  -- A brand-new season (or a copy of one with no counts at all) starts from the league's counts. A copy keeps exactly
  -- the counts of the season it copies:
  -- positions that season didn't count (e.g. an imported season whose file had no Middles) stay blank.
  if p_copy_from is null or not exists (select 1 from season_position_limits where season_id = p_copy_from) then
    insert into season_position_limits (season_id, position_id, roster_count)
    select v_id, id, roster_count from positions where league_id = p_league
    on conflict do nothing;
  end if;

  if p_copy_from is not null and p_copy_roster then
    insert into season_players (season_id, player_id, position_id)
    select v_id, sp.player_id, sp.position_id
    from season_players sp
    join players p on p.id = sp.player_id and p.is_active
    where sp.season_id = p_copy_from;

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
      -- Imported seasons keep captain deals only as links: bring those along too, in the
      -- round the partner was drafted (the admin can change it)
      insert into package_deals (team_id, player_id, round)
      select v_new_team, partner, (select min(pk.round) from picks pk where pk.season_id = p_copy_from and pk.player_id = partner)
      from (
        select case when l.player_id = v_team.captain_player_id then l.partner_id else l.player_id end as partner
        from season_links l
        where l.season_id = p_copy_from and v_team.captain_player_id in (l.player_id, l.partner_id)
      ) x
      where exists (select 1 from season_players sp where sp.season_id = v_id and sp.player_id = x.partner)
        and not exists (select 1 from package_deals d where d.team_id = v_new_team and d.player_id = x.partner)
        and not exists (select 1 from teams t where t.season_id = p_copy_from and t.captain_player_id = x.partner)
      on conflict do nothing;
    end loop;

    -- Package deals between regular players, when both are on the new roster and neither is a captain
    -- (a locked season's links also hold its captain deals, which came along above)
    insert into season_links (season_id, player_id, partner_id)
    select v_id, l.player_id, l.partner_id from season_links l
    where l.season_id = p_copy_from
      and exists (select 1 from season_players sp where sp.season_id = v_id and sp.player_id = l.player_id)
      and exists (select 1 from season_players sp where sp.season_id = v_id and sp.player_id = l.partner_id)
      and not exists (select 1 from teams t where t.season_id = p_copy_from and t.captain_player_id in (l.player_id, l.partner_id))
      and not exists (select 1 from package_deals d join teams t on t.id = d.team_id
                      where t.season_id = p_copy_from and d.player_id in (l.player_id, l.partner_id))
    on conflict do nothing;
  end if;

  return v_id;
end;
$$;
