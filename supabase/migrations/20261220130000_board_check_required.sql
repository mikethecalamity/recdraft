-- The board check is no longer optional: record_picks and undo_pick refuse a save that doesn't say what board it
-- expects (RD400), instead of saving it unchecked. Every caller sends one since 20261220110000_picks_check_board,
-- and the app's "before the migration lands" fallbacks (which saved without one) are gone.
create or replace function public.lock_board(p_season uuid, p_expect jsonb) returns void
language plpgsql
set search_path = public
as $$
declare
  s seasons;
begin
  select * into s from seasons where id = p_season for update;
  if p_expect is null then
    raise exception 'The board check is missing' using errcode = 'RD400';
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
