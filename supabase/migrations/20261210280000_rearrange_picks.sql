-- Admin fixes on a finished (not locked) draft: replaces every non-locked pick
-- at once. Captains and package deals (locked picks) stay. Leaving spots empty
-- reopens the draft at the first empty spot.
-- p_picks: [{ "team_id", "round", "overall", "player_id" }]
create function rearrange_picks(p_season uuid, p_picks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_total int;
begin
  select status, team_count * rounds into v_status, v_total from seasons where id = p_season for update;
  if v_status is distinct from 'complete' then
    raise exception 'Only a finished draft that isn''t locked can be rearranged' using errcode = 'P0001';
  end if;

  delete from picks where season_id = p_season and not is_locked;
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, is_locked)
  select p_season, (x ->> 'team_id')::uuid, (x ->> 'team_id')::uuid, (x ->> 'round')::int, (x ->> 'overall')::int,
         (x ->> 'player_id')::uuid, false
  from jsonb_array_elements(p_picks) x;

  update seasons
  set status = case when (select count(*) from picks where season_id = p_season) >= v_total then 'complete' else 'drafting' end::season_status
  where id = p_season;
end;
$$;
revoke all on function rearrange_picks(uuid, jsonb) from public, anon, authenticated;
grant execute on function rearrange_picks(uuid, jsonb) to service_role;
