-- Live boards: one short "changed" message per change, sent to everyone watching that season
-- (Realtime broadcast on topic board:<season id>). Replaces each screen listening to table changes,
-- which made Supabase check permissions for every watcher on every change, and heard undos from
-- every draft on the site. The message carries no data, only which table changed and when.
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
        jsonb_build_object('t', tg_table_name, 'at', floor(extract(epoch from clock_timestamp()) * 1000)::bigint),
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

revoke all on function public.notify_board_changed() from public, anon, authenticated;

drop trigger if exists board_changed on public.picks;
create trigger board_changed after insert or update or delete on public.picks
  for each row execute function public.notify_board_changed();

drop trigger if exists board_changed on public.teams;
create trigger board_changed after insert or update or delete on public.teams
  for each row execute function public.notify_board_changed();

drop trigger if exists board_changed on public.seasons;
create trigger board_changed after update on public.seasons
  for each row when (old.* is distinct from new.*) execute function public.notify_board_changed();

drop trigger if exists board_changed on public.mock_drafts;
create trigger board_changed after insert or update or delete on public.mock_drafts
  for each row execute function public.notify_board_changed();

drop trigger if exists board_changed on public.trades;
create trigger board_changed after insert or update or delete on public.trades
  for each row execute function public.notify_board_changed();
