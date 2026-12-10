-- Merge a duplicate player into the one being kept, in one transaction.
-- Everything that points at the duplicate (season rosters, picks, captain and
-- package-deal spots, priority lists, trades, draft history) moves to the kept
-- player; blank info on the kept player is filled from the duplicate; then the
-- duplicate is deleted. Refuses when both were in the same season, since those
-- are two separate picks that can't be combined automatically.
--
-- Returns the duplicate's photo path if it wasn't adopted, so the caller can
-- delete the file from storage.

create function merge_players(p_keep uuid, p_dupe uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid;
  v_conflict text;
  v_dupe_photo text;
  v_keep_photo text;
begin
  if p_keep = p_dupe then
    raise exception 'Pick two different players' using errcode = 'P0001';
  end if;

  select league_id, photo_path into v_league, v_keep_photo from players where id = p_keep for update;
  select photo_path into v_dupe_photo from players where id = p_dupe and league_id = v_league for update;
  if v_league is null or not found then
    raise exception 'Both players must be in the same league' using errcode = 'P0001';
  end if;

  with touched as (
    select player_id, season_id from season_players where player_id in (p_keep, p_dupe)
    union select player_id, season_id from picks where player_id in (p_keep, p_dupe)
    union select player_id, season_id from draft_history where player_id in (p_keep, p_dupe)
    union select captain_player_id, season_id from teams where captain_player_id in (p_keep, p_dupe)
    union select d.player_id, t.season_id from package_deals d join teams t on t.id = d.team_id
      where d.player_id in (p_keep, p_dupe)
  )
  select string_agg(s.name, ', ' order by s.starts_on nulls last, s.name) into v_conflict
  from seasons s
  where s.id in (select season_id from touched where player_id = p_keep)
    and s.id in (select season_id from touched where player_id = p_dupe);

  if v_conflict is not null then
    raise exception 'Both players are in %, so they can''t be merged automatically', v_conflict using errcode = 'P0001';
  end if;

  update season_players set player_id = p_keep where player_id = p_dupe;
  update picks set player_id = p_keep where player_id = p_dupe;
  update package_deals set player_id = p_keep where player_id = p_dupe;
  update teams set captain_player_id = p_keep where captain_player_id = p_dupe;
  update draft_history set player_id = p_keep where player_id = p_dupe;
  update trade_players set player_id = p_keep where player_id = p_dupe;
  -- A team that ranked both keeps the kept player's rank
  delete from priority_lists d using priority_lists k
    where d.player_id = p_dupe and k.player_id = p_keep and k.team_id = d.team_id;
  update priority_lists set player_id = p_keep where player_id = p_dupe;

  -- Fill blanks on the kept player from the duplicate (kept player's values win)
  update players k set
    last_name = case when k.last_name = '' then d.last_name else k.last_name end,
    photo_path = coalesce(k.photo_path, d.photo_path),
    field_values = d.field_values || k.field_values
  from players d
  where k.id = p_keep and d.id = p_dupe;

  insert into player_contacts (player_id, phone, email)
    select p_keep, phone, email from player_contacts where player_id = p_dupe
  on conflict (player_id) do update set
    phone = coalesce(player_contacts.phone, excluded.phone),
    email = coalesce(player_contacts.email, excluded.email);

  delete from players where id = p_dupe;

  return case when v_keep_photo is not null then v_dupe_photo end;
end;
$$;

-- Only the server (after checking the caller admins the league) may merge.
revoke all on function merge_players(uuid, uuid) from public, anon, authenticated;
grant execute on function merge_players(uuid, uuid) to service_role;
