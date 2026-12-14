-- Old drafts keep the sponsors they had. A season that shows the league's sponsors ("Use league
-- sponsors" or "Add to league sponsors") gets its own copy of them when its draft is locked (or it's
-- archived), so later changes to the league's sponsors don't change it. Seasons still being set up
-- or drafted keep following the league's list. (Logos already work this way: copied at creation.)
create or replace function freeze_season_sponsors(p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s seasons;
begin
  select * into s from seasons where id = p_season;
  if not found or coalesce(s.sponsors_mode, 'league') not in ('league', 'add') then
    return;
  end if;
  -- The league's sponsors first (as they show today), then any of the season's own after them
  update sponsors set sort_order = sort_order + 100000 where season_id = s.id;
  insert into sponsors (league_id, season_id, name, link_url, logo_path, tile, sort_order, created_at)
  select league_id, s.id, name, link_url, logo_path, tile,
         row_number() over (order by sort_order, created_at), created_at
  from sponsors where league_id = s.league_id and season_id is null;
  update seasons set sponsors_mode = 'own', own_sponsors = true where id = s.id;
end;
$$;
revoke all on function freeze_season_sponsors(uuid) from public, anon, authenticated;

create or replace function seasons_freeze_sponsors() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.status = 'locked' and old.status is distinct from 'locked')
     or (new.archived_at is not null and old.archived_at is null) then
    perform freeze_season_sponsors(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists seasons_freeze_sponsors on seasons;
create trigger seasons_freeze_sponsors after update of status, archived_at on seasons
  for each row execute function seasons_freeze_sponsors();

-- Seasons already locked or archived keep today's league sponsors
select freeze_season_sponsors(id) from seasons where status = 'locked' or archived_at is not null;
