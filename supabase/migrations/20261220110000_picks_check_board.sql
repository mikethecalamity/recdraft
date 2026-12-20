-- Saves that check the board first. A pick, an undo or placing package-deal partners works out what to do from
-- what it read a moment earlier; if anything moved since (another pick, an undo, a reshuffle, a deal placed),
-- the save is refused with 'RD409' instead of landing on the wrong team, out of turn, or splitting a deal.
-- Each save locks the season row, so these saves (and start_draft, which locks it too) run one at a time.

-- The board as the request read it: p_expect = {status, pending (overall or null), clock_deadline, clock_paused_ms,
-- picks [[overall, player_id]], slots {team_id: draft_slot}}
create or replace function public.lock_board(p_season uuid, p_expect jsonb) returns void
language plpgsql
set search_path = public
as $$
declare
  s seasons;
begin
  select * into s from seasons where id = p_season for update;
  if p_expect is null then
    return;
  end if;
  if s.id is null
    or s.status::text is distinct from p_expect->>'status'
    or (s.pending_deal->>'overall')::int is distinct from (p_expect->>'pending')::int
    or s.clock_deadline is distinct from (p_expect->>'clock_deadline')::timestamptz
    or s.clock_paused_ms is distinct from (p_expect->>'clock_paused_ms')::int
    or coalesce((select jsonb_agg(jsonb_build_array(overall, player_id) order by overall) from picks where season_id = p_season), '[]')
       is distinct from coalesce(p_expect->'picks', '[]')
    or coalesce((select jsonb_object_agg(id, draft_slot) from teams where season_id = p_season), '{}')
       is distinct from coalesce(p_expect->'slots', '{}')
  then
    raise exception 'The board changed' using errcode = 'RD409';
  end if;
end;
$$;

create or replace function public.apply_season_update(p_season uuid, p_update jsonb) returns void
language plpgsql
set search_path = public
as $$
begin
  if p_update is null then
    return;
  end if;
  update seasons set
    clock_deadline = case when p_update ? 'clock_deadline' then (p_update->>'clock_deadline')::timestamptz else clock_deadline end,
    clock_paused_ms = case when p_update ? 'clock_paused_ms' then (p_update->>'clock_paused_ms')::int else clock_paused_ms end,
    status = case when p_update ? 'status' then (p_update->>'status')::season_status else status end,
    pending_deal = case when p_update ? 'pending_deal' then nullif(p_update->'pending_deal', 'null'::jsonb) else pending_deal end
  where id = p_season;
end;
$$;

-- Seasons that got a JSON null (instead of no value) from the old record_picks count as having no waiting deal
update seasons set pending_deal = null where pending_deal = 'null'::jsonb;

-- A pick (or placed package-deal partners) and everything it brings with it, in one transaction
drop function if exists public.record_picks(uuid, jsonb, jsonb);
create function public.record_picks(p_season uuid, p_picks jsonb, p_season_update jsonb default null, p_expect jsonb default null)
returns void
language plpgsql
set search_path = public
as $$
begin
  perform lock_board(p_season, p_expect);
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, made_by, deal_of)
  select p_season, (x->>'team_id')::uuid, (x->>'team_id')::uuid, (x->>'round')::int, (x->>'overall')::int,
         (x->>'player_id')::uuid, nullif(x->>'made_by', '')::uuid, nullif(x->>'deal_of', '')::int
  from jsonb_array_elements(p_picks) x;
  perform apply_season_update(p_season, p_season_update);
end;
$$;

-- Undo: the pick, any partners or forced picks it brought, and the season's clock or status, in one transaction
create function public.undo_pick(p_season uuid, p_overall int, p_season_update jsonb, p_expect jsonb)
returns void
language plpgsql
set search_path = public
as $$
begin
  perform lock_board(p_season, p_expect);
  delete from picks where season_id = p_season and (overall = p_overall or deal_of = p_overall);
  perform apply_season_update(p_season, p_season_update);
end;
$$;

revoke all on function public.lock_board(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.apply_season_update(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.record_picks(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.undo_pick(uuid, int, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.lock_board(uuid, jsonb) to service_role;
grant execute on function public.apply_season_update(uuid, jsonb) to service_role;
grant execute on function public.record_picks(uuid, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.undo_pick(uuid, int, jsonb, jsonb) to service_role;
