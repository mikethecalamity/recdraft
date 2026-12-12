-- Default team names: "Team Nate", or "Team NateM" / "Team NateG" when two captains
-- in the season share a first name (the whole last name if the initial matches too).
-- Same rule as defaultTeamNames() in src/lib/draft/util.ts.
create or replace function default_team_name(p_season uuid, p_captain uuid) returns text
language sql stable security definer set search_path = public as $$
  select 'Team ' || trim(c.first_name) ||
    case
      when trim(c.last_name) = '' or not exists (
        select 1 from teams t join players o on o.id = t.captain_player_id
        where t.season_id = p_season and t.captain_player_id <> p_captain
          and lower(trim(o.first_name)) = lower(trim(c.first_name))
      ) then ''
      when exists (
        select 1 from teams t join players o on o.id = t.captain_player_id
        where t.season_id = p_season and t.captain_player_id <> p_captain
          and lower(trim(o.first_name)) = lower(trim(c.first_name))
          and lower(left(trim(o.last_name), 1)) = lower(left(trim(c.last_name), 1))
      ) then regexp_replace(trim(c.last_name), '\s+', '', 'g')
      else upper(left(trim(c.last_name), 1))
    end
  from players c where c.id = p_captain;
$$;

create or replace function lock_season(p_season uuid) returns void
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
    coalesce(t.name, default_team_name(p_season, t.captain_player_id)),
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

-- Draft history stores the team's name, so renaming a team keeps it in step.
create or replace function teams_rename_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_new text;
begin
  if old.name is not distinct from new.name and old.captain_player_id = new.captain_player_id then
    return new;
  end if;
  v_old := coalesce(old.name, default_team_name(old.season_id, old.captain_player_id));
  v_new := coalesce(new.name, default_team_name(new.season_id, new.captain_player_id));
  update draft_history set team_name = v_new where season_id = new.season_id and team_name = v_old;
  return new;
end;
$$;

-- Locked seasons already wrote "Team Nate" into history: move them to the new names,
-- using the team each player ended up on
update draft_history h
set team_name = default_team_name(t.season_id, t.captain_player_id)
from picks p
join teams t on t.id = p.current_team_id
where p.season_id = h.season_id
  and p.player_id = h.player_id
  and t.name is null
  and h.team_name is distinct from default_team_name(t.season_id, t.captain_player_id);
