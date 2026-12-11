-- Admins can still fix a locked draft until the season is archived.

-- Draft history stores the team's name, so renaming a team keeps it in step.
create function teams_rename_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_new text;
begin
  if old.name is not distinct from new.name and old.captain_player_id = new.captain_player_id then
    return new;
  end if;
  v_old := coalesce(old.name, 'Team ' || (select first_name from players where id = old.captain_player_id));
  v_new := coalesce(new.name, 'Team ' || (select first_name from players where id = new.captain_player_id));
  update draft_history set team_name = v_new where season_id = new.season_id and team_name = v_old;
  return new;
end;
$$;
create trigger teams_rename_history after update on teams for each row execute function teams_rename_history();

-- Rearranging a locked draft: unlock, rearrange, lock again (history rewritten).
-- Imported seasons stay as imported.
create or replace function rearrange_picks(p_season uuid, p_picks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_total int;
  v_historical boolean;
  v_was_locked boolean;
begin
  select status, team_count * rounds, is_historical into v_status, v_total, v_historical from seasons where id = p_season for update;
  if v_historical then
    raise exception 'Imported seasons can''t be rearranged here' using errcode = 'P0001';
  end if;
  if v_status not in ('complete', 'locked') then
    raise exception 'Only a finished draft can be rearranged' using errcode = 'P0001';
  end if;
  v_was_locked := v_status = 'locked';
  if v_was_locked then
    delete from draft_history where season_id = p_season;
    delete from season_links where season_id = p_season;
  end if;

  delete from picks where season_id = p_season and not is_locked;
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, is_locked)
  select p_season, (x ->> 'team_id')::uuid, (x ->> 'team_id')::uuid, (x ->> 'round')::int, (x ->> 'overall')::int,
         (x ->> 'player_id')::uuid, false
  from jsonb_array_elements(p_picks) x;

  if (select count(*) from picks where season_id = p_season) >= v_total then
    update seasons set status = 'complete' where id = p_season;
    -- It was locked: lock it again, which rewrites draft history
    if v_was_locked then
      perform lock_season(p_season);
    end if;
  else
    -- Empty spots: back to drafting (and unlocked)
    update seasons set status = 'drafting' where id = p_season;
  end if;
end;
$$;
