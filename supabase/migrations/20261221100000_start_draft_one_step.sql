-- Starting the draft in one step: the order, the locked picks, the picks with only one possible outcome (forced), and
-- the fresh clock are saved in one transaction under the season's row lock. Before, the forced picks and the clock
-- reset were separate writes after start_draft, so a captain's first pick could land in between (and the forced insert
-- then failed silently, or the reset cleared that pick's clock).
-- A new version with two more arguments; the old three-argument one stays until the app has moved over.
create function public.start_draft(p_season uuid, p_slots jsonb, p_locked_picks jsonb, p_forced_picks jsonb, p_complete boolean)
returns void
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

  -- Spots with only one possible pick: not locked, not part of a deal
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id)
  select p_season, (p ->> 'team_id')::uuid, (p ->> 'team_id')::uuid, (p ->> 'round')::int,
         (p ->> 'overall')::int, (p ->> 'player_id')::uuid
  from jsonb_array_elements(p_forced_picks) p;

  -- The timer waits for the admin; a fresh draft isn't paused; every spot forced (rare) means it's already complete
  update seasons set
    status = case when p_complete then 'complete'::season_status else 'drafting'::season_status end,
    draft_started_at = coalesce(draft_started_at, now()),
    clock_deadline = null,
    clock_paused_ms = null,
    pending_deal = null,
    picks_paused = false
  where id = p_season;
end;
$$;
revoke all on function public.start_draft(uuid, jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.start_draft(uuid, jsonb, jsonb, jsonb, boolean) to service_role;
