-- Private leagues: only the league's admins and site admins can see them (the
-- league page, its seasons, players and boards). "Go to your league" doesn't find
-- them for anyone else.
alter table leagues add column is_private boolean not null default false;

create function league_visible(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leagues l where l.id = p_league and (not l.is_private or is_league_admin(l.id)));
$$;

-- A season is visible when it and its league are (private either way: admins only)
create or replace function season_visible(p_season uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from seasons s join leagues l on l.id = s.league_id
    where s.id = p_season and ((not s.is_private and not l.is_private) or is_league_admin(s.league_id))
  );
$$;

drop policy "public read" on leagues;
create policy "public read" on leagues for select using (not is_private or is_league_admin(id));
drop policy "public read" on seasons;
create policy "public read" on seasons for select using ((not is_private and league_visible(league_id)) or is_league_admin(league_id));
drop policy "public read" on positions;
create policy "public read" on positions for select using (league_visible(league_id));
drop policy "public read" on custom_fields;
create policy "public read" on custom_fields for select using (league_visible(league_id));
drop policy "public read" on players;
create policy "public read" on players for select using (league_visible(league_id));
drop policy "public read" on draft_history;
create policy "public read" on draft_history for select using (season_visible(season_id));
drop policy "public read" on sponsors;
create policy "public read" on sponsors for select using (league_visible(league_id) and (season_id is null or season_visible(season_id)));
