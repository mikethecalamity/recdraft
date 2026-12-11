-- Email is optional for players. A captain without one logs in with their captain
-- link as a stand-in address, player-<player id>@players.recdraft.app (never mailed),
-- so it counts as theirs too.
create or replace function is_league_captain(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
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
  );
$$;

create or replace function is_team_captain(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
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
  );
$$;
