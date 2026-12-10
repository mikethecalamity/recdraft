-- Locking a finished draft makes it final and writes it into draft history.
create function lock_season(p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_positions boolean;
begin
  select status, positions_enabled into v_status, v_positions from seasons where id = p_season for update;
  if v_status = 'locked' then
    raise exception 'This draft is already locked' using errcode = 'P0001';
  end if;
  if v_status is distinct from 'complete' then
    raise exception 'Every pick has to be in before you lock the draft' using errcode = 'P0001';
  end if;

  delete from draft_history where season_id = p_season;
  insert into draft_history (player_id, season_id, round, overall, position_id, team_name, is_captain)
  select
    p.player_id, p_season, p.round, p.overall,
    case when v_positions then sp.position_id end,
    -- The team they ended up on (after any trades), by the name shown on the board
    coalesce(t.name, 'Team ' || c.first_name),
    exists (select 1 from teams x where x.season_id = p_season and x.captain_player_id = p.player_id)
  from picks p
  join teams t on t.id = p.current_team_id
  join players c on c.id = t.captain_player_id
  left join season_players sp on sp.season_id = p_season and sp.player_id = p.player_id
  where p.season_id = p_season;

  -- Package deals, both ways, so history shows who each was paired with
  insert into season_links (season_id, player_id, partner_id)
  select p_season, d.player_id, t.captain_player_id
  from package_deals d join teams t on t.id = d.team_id where t.season_id = p_season
  union
  select p_season, t.captain_player_id, d.player_id
  from package_deals d join teams t on t.id = d.team_id where t.season_id = p_season
  on conflict do nothing;

  update seasons set status = 'locked' where id = p_season;
end;
$$;

-- Undo a lock (to fix a pick). Imported past seasons stay locked.
create function unlock_season(p_season uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_historical boolean;
begin
  select status, is_historical into v_status, v_historical from seasons where id = p_season for update;
  if v_status is distinct from 'locked' then
    raise exception 'This draft isn''t locked' using errcode = 'P0001';
  end if;
  if v_historical then
    raise exception 'Imported seasons stay locked' using errcode = 'P0001';
  end if;
  delete from draft_history where season_id = p_season;
  delete from season_links where season_id = p_season;
  update seasons set status = 'complete' where id = p_season;
end;
$$;

revoke all on function lock_season(uuid) from public, anon, authenticated;
revoke all on function unlock_season(uuid) from public, anon, authenticated;
grant execute on function lock_season(uuid) to service_role;
grant execute on function unlock_season(uuid) to service_role;

-- Seasons archive themselves once their end month is over. Unarchiving by hand
-- sets keep_active so it doesn't archive again.
alter table seasons add column keep_active boolean not null default false;

create function auto_archive_seasons(p_league uuid) returns int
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
      and status <> 'drafting'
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
revoke all on function auto_archive_seasons(uuid) from public, anon, authenticated;
grant execute on function auto_archive_seasons(uuid) to service_role;
