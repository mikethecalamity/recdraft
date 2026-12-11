-- "Also a player": an admin can link their login to their own player record, so
-- they're recognized as that player's captain even if their login email differs
-- from the email on the player record.
alter table league_admins add column player_id uuid references players on delete set null;

create or replace function is_team_captain(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from teams t
    join player_contacts c on c.player_id = t.captain_player_id
    where t.id = p_team
      and c.email is not null
      and c.email = (auth.jwt() ->> 'email')::citext
  ) or exists (
    select 1 from teams t
    join seasons s on s.id = t.season_id
    join league_admins a on a.league_id = s.league_id and a.user_id = auth.uid()
    where t.id = p_team and a.player_id = t.captain_player_id
  );
$$;
