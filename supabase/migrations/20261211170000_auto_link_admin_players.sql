-- "Also a player" links itself: when an admin or owner's login email matches
-- exactly one player's email in the league, link them to that player. Runs when
-- someone becomes an admin and when a player's email is added or changed, and
-- once now for everyone. It never replaces a link that's already set, and an
-- admin can still change or clear it on the Admins page.
create or replace function link_admin_players(p_league uuid default null, p_user uuid default null) returns void
language sql security definer set search_path = public as $$
  update league_admins a
  set player_id = m.player_id
  from (
    select a2.league_id, a2.user_id, (array_agg(p.id))[1] as player_id, count(*) as n
    from league_admins a2
    join auth.users u on u.id = a2.user_id
    join players p on p.league_id = a2.league_id
    join player_contacts c on c.player_id = p.id
    where a2.player_id is null
      and u.email is not null
      and c.email = u.email::citext
      and (p_league is null or a2.league_id = p_league)
      and (p_user is null or a2.user_id = p_user)
    group by a2.league_id, a2.user_id
  ) m
  where a.league_id = m.league_id and a.user_id = m.user_id and m.n = 1;
$$;
revoke execute on function link_admin_players(uuid, uuid) from public, anon, authenticated;

create or replace function link_admin_players_on_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform link_admin_players(new.league_id, new.user_id);
  return null;
end;
$$;

create or replace function link_admin_players_on_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is not null then
    perform link_admin_players((select league_id from players where id = new.player_id), null);
  end if;
  return null;
end;
$$;

drop trigger if exists league_admins_link_player on league_admins;
create trigger league_admins_link_player after insert on league_admins
  for each row execute function link_admin_players_on_admin();

drop trigger if exists player_contacts_link_admin on player_contacts;
create trigger player_contacts_link_admin after insert or update of email on player_contacts
  for each row execute function link_admin_players_on_contact();

select link_admin_players();
