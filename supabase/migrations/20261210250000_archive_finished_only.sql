-- Only finished drafts (complete or locked) archive, by hand or automatically.
create or replace function auto_archive_seasons(p_league uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_season record;
  v_count int := 0;
begin
  for v_season in
    select id, status from seasons
    where league_id = p_league
      and archived_at is null
      and not keep_active
      and not is_historical
      and status in ('complete', 'locked')
      and ends_on is not null
      and (ends_on + interval '1 month')::date <= current_date
    for update
  loop
    if v_season.status = 'complete' then
      perform lock_season(v_season.id);
    end if;
    update seasons set archived_at = now() where id = v_season.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
