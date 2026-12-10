-- Season lifecycle, each in one transaction. Only the server (service role)
-- may call these, after checking the caller admins the league and, for drafts,
-- validating everything with the draft engine (src/lib/draft).

-- Creates a season. Settings come from `p_copy_from` (the previous season) when
-- given, otherwise from the league's defaults. With p_copy_roster, the copied
-- season's players (with positions), captains and package deals come along too.
create function create_season(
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
    insert into seasons (league_id, name, slug, starts_on, ends_on, link_url, rounds, format, reverse_final_round,
                         captain_on_team, count_mode, order_mode, positions_enabled)
    select p_league, p_name, p_slug, p_starts_on, p_ends_on, p_link_url, rounds, format, reverse_final_round,
           captain_on_team, count_mode, order_mode, positions_enabled
    from seasons where id = p_copy_from
    returning id into v_id;

    insert into season_position_limits (season_id, position_id, roster_count)
    select v_id, position_id, roster_count from season_position_limits where season_id = p_copy_from;
  else
    insert into seasons (league_id, name, slug, starts_on, ends_on, link_url, rounds, format, reverse_final_round,
                         captain_on_team, count_mode, order_mode, positions_enabled)
    select p_league, p_name, p_slug, p_starts_on, p_ends_on, p_link_url, rounds, format, reverse_final_round,
           captain_on_team, count_mode, order_mode, positions_enabled
    from leagues where id = p_league
    returning id into v_id;
  end if;

  -- Positions added to the league since the copied season use league counts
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

-- Starts (or, before any real pick, reshuffles) a draft: sets every team's draft
-- slot, inserts the captain/package-deal picks and marks the season drafting.
--   p_slots: [{"team_id": "...", "slot": 1}, ...]
--   p_locked_picks: [{"team_id": "...", "round": 1, "overall": 3, "player_id": "..."}, ...]
create function start_draft(p_season uuid, p_slots jsonb, p_locked_picks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
begin
  select status into v_status from seasons where id = p_season for update;
  if v_status is null then
    raise exception 'Season not found' using errcode = 'P0001';
  end if;
  if v_status = 'drafting' and exists (select 1 from picks where season_id = p_season and not is_locked) then
    raise exception 'Picks have been made, so the order can''t change. Cancel the draft to start over.' using errcode = 'P0001';
  end if;
  if v_status not in ('setup', 'drafting') then
    raise exception 'This draft is already finished' using errcode = 'P0001';
  end if;

  delete from picks where season_id = p_season;
  update teams set draft_slot = null where season_id = p_season;
  update teams t set draft_slot = (s ->> 'slot')::int
  from jsonb_array_elements(p_slots) s
  where t.id = (s ->> 'team_id')::uuid and t.season_id = p_season;

  if exists (select 1 from teams where season_id = p_season and draft_slot is null) then
    raise exception 'Every team needs a draft slot' using errcode = 'P0001';
  end if;

  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, is_locked)
  select p_season, (p ->> 'team_id')::uuid, (p ->> 'team_id')::uuid, (p ->> 'round')::int,
         (p ->> 'overall')::int, (p ->> 'player_id')::uuid, true
  from jsonb_array_elements(p_locked_picks) p;

  update seasons set status = 'drafting', draft_started_at = coalesce(draft_started_at, now()) where id = p_season;
end;
$$;

-- Cancels a started draft: removes all picks and the order, back to setup.
create function cancel_draft(p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
begin
  select status into v_status from seasons where id = p_season for update;
  if v_status = 'locked' then
    raise exception 'This draft is locked and can''t be cancelled' using errcode = 'P0001';
  end if;
  delete from trades where season_id = p_season;
  delete from picks where season_id = p_season;
  update teams set draft_slot = null where season_id = p_season;
  update seasons set status = 'setup', draft_started_at = null where id = p_season;
end;
$$;

revoke all on function create_season(uuid, text, text, date, date, text, uuid, boolean) from public, anon, authenticated;
revoke all on function start_draft(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function cancel_draft(uuid) from public, anon, authenticated;
grant execute on function create_season(uuid, text, text, date, date, text, uuid, boolean) to service_role;
grant execute on function start_draft(uuid, jsonb, jsonb) to service_role;
grant execute on function cancel_draft(uuid) to service_role;
