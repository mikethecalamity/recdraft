-- The privacy rules' helper functions, word for word the same, but in plpgsql. Written in sql, each one is planned again for
-- every row it checks: a visitor counting the live site's draft history took 32 ms, against 0.2 ms without the rules. plpgsql
-- keeps its plans for the connection. Any new helper the rules call belongs in plpgsql too. (The same fix as RecGames.)

create or replace function is_site_admin() returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return (
    select exists (
      select 1 from site_admins
      where email = lower(auth.jwt() ->> 'email')
        and (
          from_settings
          or (phone is not null
              and exists (
                select 1 from auth.users u
                join site_admin_codes c on c.user_id = u.id
                where u.id = auth.uid()
                  and u.last_sign_in_at > now() - interval '24 hours'
                  and c.used_at >= u.last_sign_in_at
              ))
        )
    )
  );
end;
$$;

create or replace function is_league_admin(p_league uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return (
    select exists (select 1 from league_admins where league_id = p_league and user_id = auth.uid())
        or is_site_admin()
  );
end;
$$;

create or replace function league_visible(p_league uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return (
    select exists (select 1 from leagues l where l.id = p_league and (not l.is_private or is_league_admin(l.id)))
  );
end;
$$;

create or replace function season_visible(p_season uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return (
    select exists (
      select 1 from seasons s join leagues l on l.id = s.league_id
      where s.id = p_season and ((not s.is_private and not l.is_private) or is_league_admin(s.league_id))
    )
  );
end;
$$;

create or replace function season_league(p_season uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  return (select league_id from seasons where id = p_season);
end;
$$;

create or replace function team_league(p_team uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  return (select s.league_id from teams t join seasons s on s.id = t.season_id where t.id = p_team);
end;
$$;

create or replace function is_league_captain(p_league uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return (
    select exists (
      select 1
      from teams t
      join seasons s on s.id = t.season_id
      left join player_contacts c on c.player_id = t.captain_player_id
      where s.league_id = p_league
        and s.status <> 'locked'
        and (
          (c.email is not null and c.email = (auth.jwt() ->> 'email')::citext)
          or (auth.jwt() ->> 'email') = 'player-' || t.captain_player_id || '@players.recdraft.app'
        )
    )
  );
end;
$$;

create or replace function is_team_captain(p_team uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return (
    select exists (
      select 1 from teams t
      left join player_contacts c on c.player_id = t.captain_player_id
      where t.id = p_team
        and (
          (c.email is not null and c.email = (auth.jwt() ->> 'email')::citext)
          or (auth.jwt() ->> 'email') = 'player-' || t.captain_player_id || '@players.recdraft.app'
        )
    ) or exists (
      select 1 from teams t
      join seasons s on s.id = t.season_id
      join league_admins a on a.league_id = s.league_id and a.user_id = auth.uid()
      where t.id = p_team and a.player_id = t.captain_player_id
    )
  );
end;
$$;

-- Tables with many rows ask once per query which seasons or leagues this person may see, not once per row. These lists must say
-- the same as season_visible and league_visible: supabase/test/fast_rules.test.sql compares them.
-- shortcut: lists every public season on the site, a few ms at 5,000 of them; past that, check the query's own season instead
create function visible_leagues() returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if is_site_admin() then
    return query select l.id from leagues l;
  else
    return query
      select l.id from leagues l
      where not l.is_private or l.id in (select a.league_id from league_admins a where a.user_id = auth.uid());
  end if;
end;
$$;

create function visible_seasons() returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if is_site_admin() then
    return query select s.id from seasons s;
  else
    return query
      select s.id from seasons s join leagues l on l.id = s.league_id
      where (not s.is_private and not l.is_private)
         or l.id in (select a.league_id from league_admins a where a.user_id = auth.uid());
  end if;
end;
$$;

-- The rules run as the visitor, so visitors need these; each only says what the person asking may already see
grant execute on function visible_leagues(), visible_seasons() to anon, authenticated, service_role;

alter policy "public read" on draft_history using (season_id in (select visible_seasons()));
alter policy "public read" on picks using (season_id in (select visible_seasons()));
alter policy "public read" on season_players using (season_id in (select visible_seasons()));
alter policy "public read" on season_links using (season_id in (select visible_seasons()));
alter policy "public read" on teams using (season_id in (select visible_seasons()));
alter policy "public read" on players using (league_id in (select visible_leagues()));
