-- Package deals between any two players, not just with a captain.
--
-- Captain deals stay in package_deals (with a round picked ahead of time); a captain
-- can now have more than one. Deals between regular players live in season_links
-- (both directions) for every season, not just imported ones. When one of them is
-- drafted the draft pauses (seasons.pending_deal) until an admin picks which open
-- round each partner fills; those picks remember the pick that brought them (deal_of)
-- so undoing that pick takes them back too.

drop index if exists package_deals_one_per_team;

alter table picks add column deal_of int;
alter table seasons add column pending_deal jsonb;

-- Locking copies captain deals into season_links for history. Unlocking and
-- rearranging now take back only those, keeping the regular players' deals.
create function delete_captain_links(p_season uuid) returns void
language sql security definer set search_path = public as $$
  delete from season_links l
  using package_deals d join teams t on t.id = d.team_id
  where t.season_id = p_season and l.season_id = p_season
    and ((l.player_id = d.player_id and l.partner_id = t.captain_player_id)
      or (l.player_id = t.captain_player_id and l.partner_id = d.player_id));
$$;
revoke all on function delete_captain_links(uuid) from public, anon, authenticated;
grant execute on function delete_captain_links(uuid) to service_role;

create or replace function unlock_season(p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_historical boolean;
begin
  select status, is_historical into v_status, v_historical from seasons where id = p_season for update;
  if v_status is distinct from 'locked' then
    raise exception 'This draft isn''t locked' using errcode = 'P0001';
  end if;
  if v_historical then
    raise exception 'Imported seasons stay locked' using errcode = 'P0001';
  end if;
  delete from draft_history where season_id = p_season;
  perform delete_captain_links(p_season);
  update seasons set status = 'complete' where id = p_season;
end;
$$;

create or replace function rearrange_picks(p_season uuid, p_picks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_total int;
  v_historical boolean;
  v_was_locked boolean;
begin
  select status, team_count * rounds, is_historical into v_status, v_total, v_historical from seasons where id = p_season for update;
  if v_historical then
    raise exception 'Imported seasons can''t be rearranged here' using errcode = 'P0001';
  end if;
  if v_status not in ('complete', 'locked') then
    raise exception 'Only a finished draft can be rearranged' using errcode = 'P0001';
  end if;
  v_was_locked := v_status = 'locked';
  if v_was_locked then
    delete from draft_history where season_id = p_season;
    perform delete_captain_links(p_season);
  end if;

  delete from picks where season_id = p_season and not is_locked;
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, is_locked)
  select p_season, (x ->> 'team_id')::uuid, (x ->> 'team_id')::uuid, (x ->> 'round')::int, (x ->> 'overall')::int,
         (x ->> 'player_id')::uuid, false
  from jsonb_array_elements(p_picks) x;

  if (select count(*) from picks where season_id = p_season) >= v_total then
    update seasons set status = 'complete' where id = p_season;
    -- It was locked: lock it again, which rewrites draft history
    if v_was_locked then
      perform lock_season(p_season);
    end if;
  else
    -- Empty spots: back to drafting (and unlocked)
    update seasons set status = 'drafting' where id = p_season;
  end if;
end;
$$;

-- Copying a roster also brings regular players' package deals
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

-- Merging players keeps their package deals: move them, then merge (one transaction,
-- so a merge that's refused leaves them where they were)
create function merge_players_with_links(p_keep uuid, p_dupe uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  update season_links set player_id = p_keep where player_id = p_dupe;
  update season_links set partner_id = p_keep where partner_id = p_dupe;
  return merge_players(p_keep, p_dupe);
end;
$$;
revoke all on function merge_players_with_links(uuid, uuid) from public, anon, authenticated;
grant execute on function merge_players_with_links(uuid, uuid) to service_role;
