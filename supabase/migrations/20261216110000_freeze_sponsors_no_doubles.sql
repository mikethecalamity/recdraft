-- Locking a draft doubled a sponsor: the season still had its own copy of a sponsor from when it was set to
-- its own list earlier, hidden while it showed the league's list, and locking kept that copy next to the
-- fresh one. Now a season on the league's list drops its hidden leftovers when locked, and a season that adds
-- to the league's list doesn't get a second copy of a sponsor it already has.
create or replace function freeze_season_sponsors(p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s seasons;
begin
  select * into s from seasons where id = p_season;
  if not found or coalesce(s.sponsors_mode, 'league') not in ('league', 'add') then
    return;
  end if;
  if coalesce(s.sponsors_mode, 'league') = 'league' then
    -- Its own list wasn't showing, so it isn't part of what this draft had
    delete from sponsors where season_id = s.id;
  end if;
  -- The league's sponsors first (as they show today), then any of the season's own after them
  update sponsors set sort_order = sort_order + 100000 where season_id = s.id;
  insert into sponsors (league_id, season_id, name, link_url, logo_path, tile, sort_order, created_at)
  select l.league_id, s.id, l.name, l.link_url, l.logo_path, l.tile,
         row_number() over (order by l.sort_order, l.created_at), l.created_at
  from sponsors l
  where l.league_id = s.league_id and l.season_id is null
    and not exists (
      select 1 from sponsors o
      where o.season_id = s.id and o.name = l.name
        and o.logo_path is not distinct from l.logo_path and o.link_url is not distinct from l.link_url
    );
  update seasons set sponsors_mode = 'own', own_sponsors = true where id = s.id;
end;
$$;
revoke all on function freeze_season_sponsors(uuid) from public, anon, authenticated;

-- Seasons already doubled: keep the first of each identical sponsor
delete from sponsors a
using sponsors b
where a.season_id is not null and a.season_id = b.season_id and a.id <> b.id
  and a.name = b.name and a.logo_path is not distinct from b.logo_path and a.link_url is not distinct from b.link_url
  and (a.sort_order, a.created_at, a.id) > (b.sort_order, b.created_at, b.id);
