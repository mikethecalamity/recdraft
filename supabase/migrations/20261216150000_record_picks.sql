-- A pick in one step: the pick, any picks it brings with it (package-deal partners, only-valid-choice picks)
-- and the season's clock or status change, all in one transaction. Screens then hear about one change
-- (one "at" below) and reload once per pick instead of twice.
create or replace function public.record_picks(p_season uuid, p_picks jsonb, p_season_update jsonb default null)
returns void
language plpgsql
set search_path = public
as $$
begin
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, made_by, deal_of)
  select p_season, (x->>'team_id')::uuid, (x->>'team_id')::uuid, (x->>'round')::int, (x->>'overall')::int,
         (x->>'player_id')::uuid, nullif(x->>'made_by', '')::uuid, nullif(x->>'deal_of', '')::int
  from jsonb_array_elements(p_picks) x;
  if p_season_update is not null then
    update seasons set
      clock_deadline = case when p_season_update ? 'clock_deadline' then (p_season_update->>'clock_deadline')::timestamptz else clock_deadline end,
      clock_paused_ms = case when p_season_update ? 'clock_paused_ms' then (p_season_update->>'clock_paused_ms')::int else clock_paused_ms end,
      status = case when p_season_update ? 'status' then (p_season_update->>'status')::season_status else status end,
      pending_deal = case when p_season_update ? 'pending_deal' then p_season_update->'pending_deal' else pending_deal end
    where id = p_season;
  end if;
end;
$$;
revoke all on function public.record_picks(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.record_picks(uuid, jsonb, jsonb) to service_role;

-- Changes made together (one transaction) carry the same "at", so screens treat them as one change
create or replace function public.notify_board_changed() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
begin
  if tg_table_name = 'seasons' then
    sid := case when tg_op = 'DELETE' then old.id else new.id end;
  else
    sid := case when tg_op = 'DELETE' then old.season_id else new.season_id end;
  end if;
  if sid is not null then
    begin
      perform realtime.send(
        jsonb_build_object('t', tg_table_name, 'at', floor(extract(epoch from now()) * 1000)::bigint),
        'changed',
        'board:' || sid::text,
        false
      );
    exception when others then
      -- A live-update hiccup must never block a pick
      null;
    end;
  end if;
  return null;
end;
$$;
