-- The once-per-query lists (visible_seasons, visible_leagues) say exactly what the one-at-a-time checks (season_visible,
-- league_visible) say, for every kind of person, in every mix of private and public. Everything is rolled back. Made-up names only.
-- Run it on a local database after changing any privacy rule or the helpers they call (`npx supabase start` first):
--   docker exec -i supabase_db_recdraft psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/test/fast_rules.test.sql && echo passed
begin;

insert into auth.users (id, email, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000000b1', 'test-owner1@example.com', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'test-owner2@example.com', now()),
  ('00000000-0000-0000-0000-0000000000b3', 'test-stranger@example.com', now()),
  ('00000000-0000-0000-0000-0000000000b4', 'test-siteadmin@example.com', now());
insert into site_admins (email, from_settings) values ('test-siteadmin@example.com', true);
insert into leagues (id, slug, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'test-otters', 'Otters'), ('00000000-0000-0000-0000-0000000000c2', 'test-herons', 'Herons');
insert into league_admins (league_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b2', 'owner');
insert into seasons (league_id, slug, name, rounds, format, reverse_final_round, captain_on_team, count_mode, order_mode, positions_enabled)
  select l.id, 's' || n, 'S' || n, 7, 'snake', false, true, 'exact', 'shuffle', false from leagues l, generate_series(1, 2) n
  where l.slug like 'test-%';
insert into players (league_id, slug, first_name) select l.id, 'p' || n, 'Player ' || n from leagues l, generate_series(1, 3) n
  where l.slug like 'test-%';
create temp table mine as
  select s.id as season, l.id as league from seasons s join leagues l on l.id = s.league_id where l.slug like 'test-%';
insert into season_players (season_id, player_id) select m.season, p.id from mine m join players p on p.league_id = m.league;
insert into draft_history (season_id, player_id, round, overall) select m.season, p.id, 1, 1 from mine m join players p on p.league_id = m.league;
insert into teams (season_id, captain_player_id) select m.season, p.id from mine m join players p on p.league_id = m.league and p.slug = 'p1';
insert into picks (season_id, team_id, round, overall, player_id, current_team_id)
  select t.season_id, t.id, 1, 1, t.captain_player_id, t.id from teams t join mine m on m.season = t.season_id;
insert into season_links (season_id, player_id, partner_id)
  select m.season, a.id, b.id from mine m join players a on a.league_id = m.league and a.slug = 'p2'
    join players b on b.league_id = m.league and b.slug = 'p3';

do $$
declare
  mix int; who record; t text; got bigint; should bigint; refused int := 0; allowed int := 0;
begin
  for mix in 0..7 loop
    update leagues set is_private = (mix & 1) > 0 where slug = 'test-otters';
    update leagues set is_private = (mix & 2) > 0 where slug = 'test-herons';
    update seasons set is_private = (mix & 4) > 0 where id in (select season from mine) and slug = 's1';
    for who in select * from (values ('anon', null), ('authenticated', 'b1'), ('authenticated', 'b2'), ('authenticated', 'b3'),
        ('authenticated', 'b4')) v (role, u) loop
      perform set_config('request.jwt.claims', json_strip_nulls(json_build_object('role', who.role,
        'sub', ('00000000-0000-0000-0000-0000000000' || who.u)::uuid,
        'email', (select email from auth.users where id = ('00000000-0000-0000-0000-0000000000' || who.u)::uuid)))::text, true);
      foreach t in array array['draft_history', 'picks', 'season_players', 'season_links', 'teams', 'players'] loop
        -- What the rules let this person read, against the one-at-a-time check over every row
        execute format('set local role %I', who.role);
        execute format('select count(*) from %I', t) into got;
        reset role;
        execute format('select count(*) from %I where %s', t,
          case t when 'players' then 'league_visible(league_id)' else 'season_visible(season_id)' end) into should;
        if got <> should then raise exception 'mix %, % %: reads % rows of %, should be %', mix, who.role, who.u, got, t, should; end if;
      end loop;
      if exists (select 1 from seasons where season_visible(id) is distinct from (id in (select visible_seasons()))) then
        raise exception 'mix %, % %: visible_seasons differs from season_visible', mix, who.role, who.u;
      end if;
      if exists (select 1 from leagues where league_visible(id) is distinct from (id in (select visible_leagues()))) then
        raise exception 'mix %, % %: visible_leagues differs from league_visible', mix, who.role, who.u;
      end if;
      -- Said outright too, in case both ever go wrong the same way: a private league is only for its own admins and site admins
      if (mix & 1) > 0 and coalesce(who.u, '') not in ('b1', 'b4')
          and exists (select 1 from mine where league = '00000000-0000-0000-0000-0000000000c1' and season in (select visible_seasons())) then
        raise exception 'mix %, % %: sees a private league', mix, who.role, who.u;
      end if;
      if (mix & 4) > 0 and coalesce(who.u, 'b3') = 'b3' and exists (
          select 1 from seasons where slug = 's1' and id in (select season from mine) and id in (select visible_seasons())) then
        raise exception 'mix %, % %: sees a private season', mix, who.role, who.u;
      end if;
      refused := refused + (select count(*) from mine where season not in (select visible_seasons()));
      allowed := allowed + (select count(*) from mine where season in (select visible_seasons()));
    end loop;
  end loop;
  -- It would prove nothing if everyone were always let in, or always refused
  if refused = 0 or allowed = 0 then raise exception 'nobody was refused, or nobody was let in'; end if;
end;
$$;

-- A helper the rules call that's written in sql is planned again for every row (20261226120000_fast_rules.sql)
do $$
declare slow text;
begin
  select string_agg(distinct p.proname, ', ') into slow
  from pg_proc p join pg_language l on l.oid = p.prolang
    join pg_policies y on y.schemaname = 'public' and concat(y.qual, y.with_check) ~ ('\m' || p.proname || '\(')
  where p.pronamespace = 'public'::regnamespace and l.lanname = 'sql';
  if slow is not null then raise exception 'Write these in plpgsql, not sql: %', slow; end if;
end;
$$;

rollback;
