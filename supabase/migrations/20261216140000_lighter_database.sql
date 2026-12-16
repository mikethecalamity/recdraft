-- Less database work per request (see PERFORMANCE.md). Nothing changes about who can see or edit what.

-- 1. Live boards no longer listen to table changes (they get one "changed" message from the board_changed
--    trigger), so stop streaming these tables into Realtime.
do $$
declare t text;
begin
  foreach t in array array['seasons', 'teams', 'picks', 'trades', 'mock_drafts'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;

-- 2. "admin write" covered every action, reads included, so every read ran the admin check on every row as well
--    as the read rule. Each table's read rule already lets admins see their league (league_visible /
--    season_visible / the mock and contact read rules include is_league_admin), so admin rules now cover writes only.
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('custom_fields', 'is_league_admin(league_id)'),
      ('players', 'is_league_admin(league_id)'),
      ('positions', 'is_league_admin(league_id)'),
      ('draft_history', 'is_league_admin(season_league(season_id))'),
      ('mock_drafts', '(team_id is null and is_league_admin((select s.league_id from seasons s where s.id = mock_drafts.season_id)))'),
      ('player_contacts', 'is_league_admin((select p.league_id from players p where p.id = player_contacts.player_id))')
    ) as v(tbl, rule)
  loop
    execute format('drop policy if exists "admin write" on public.%I', r.tbl);
    execute format('drop policy if exists "admin insert" on public.%I', r.tbl);
    execute format('drop policy if exists "admin update" on public.%I', r.tbl);
    execute format('drop policy if exists "admin delete" on public.%I', r.tbl);
    execute format('create policy "admin insert" on public.%I for insert with check (%s)', r.tbl, r.rule);
    execute format('create policy "admin update" on public.%I for update using (%s) with check (%s)', r.tbl, r.rule, r.rule);
    execute format('create policy "admin delete" on public.%I for delete using (%s)', r.tbl, r.rule);
  end loop;
end $$;

-- 3. Indexes for the columns boards and pick checks join on (and for deletes that cascade through them)
create index if not exists picks_player_id_idx on public.picks (player_id);
create index if not exists picks_current_team_id_idx on public.picks (current_team_id);
create index if not exists picks_team_id_idx on public.picks (team_id);
create index if not exists teams_captain_player_id_idx on public.teams (captain_player_id);
create index if not exists season_links_player_id_idx on public.season_links (player_id);
create index if not exists season_links_partner_id_idx on public.season_links (partner_id);
create index if not exists league_admins_user_id_idx on public.league_admins (user_id);
create index if not exists sponsors_season_id_idx on public.sponsors (season_id);
create index if not exists mock_drafts_team_id_idx on public.mock_drafts (team_id);
create index if not exists priority_lists_player_id_idx on public.priority_lists (player_id);
create index if not exists package_deals_player_id_idx on public.package_deals (player_id);
create index if not exists trades_from_team_id_idx on public.trades (from_team_id);
create index if not exists trades_to_team_id_idx on public.trades (to_team_id);
create index if not exists trade_players_player_id_idx on public.trade_players (player_id);

-- 4. Activity log: work out who's signed in once per query, not once per row
drop policy if exists "League admins read their league's activity" on public.activity_log;
create policy "League admins read their league's activity" on public.activity_log for select using (
  exists (select 1 from public.league_admins la where la.league_id = activity_log.league_id and la.user_id = (select auth.uid()))
);
