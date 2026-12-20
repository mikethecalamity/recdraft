-- One "changed" message per save: a pick that brings partners or forced picks touches several rows, and the
-- trigger used to send one message per row. Now it sends once per season per transaction (same payload, same "at").
create or replace function public.notify_board_changed() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
  sent text;
begin
  if tg_table_name = 'seasons' then
    sid := case when tg_op = 'DELETE' then old.id else new.id end;
  else
    sid := case when tg_op = 'DELETE' then old.season_id else new.season_id end;
  end if;
  if sid is not null then
    -- Seasons already announced in this transaction (transaction-local setting, gone at commit)
    sent := coalesce(current_setting('recdraft.board_sent', true), '');
    if position(sid::text in sent) > 0 then
      return null;
    end if;
    begin
      perform realtime.send(
        jsonb_build_object('t', tg_table_name, 'at', floor(extract(epoch from now()) * 1000)::bigint),
        'changed',
        'board:' || sid::text,
        false
      );
      perform set_config('recdraft.board_sent', sent || ',' || sid::text, true);
    exception when others then
      -- A live-update hiccup must never block a pick
      null;
    end;
  end if;
  return null;
end;
$$;
