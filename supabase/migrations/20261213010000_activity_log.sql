-- Who's using what: captain logins, picks, trades, mock drafts, admin actions and board views,
-- per league. Written only by the server (service key); league admins can read their league's.
-- Kept 90 days (older rows are cleared when the Activity page loads).
create table activity_log (
  id bigint generated always as identity primary key,
  league_id uuid not null references leagues (id) on delete cascade,
  season_id uuid references seasons (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null,
  -- public, captain, admin, guest
  actor_type text not null default 'public',
  actor_label text,
  user_id uuid,
  ip text,
  user_agent text,
  place text,
  detail jsonb
);
create index activity_log_league_at on activity_log (league_id, at desc);
create index activity_log_dedupe on activity_log (season_id, kind, ip, at desc);

alter table activity_log enable row level security;
create policy "League admins read their league's activity" on activity_log for select
  using (exists (select 1 from league_admins la where la.league_id = activity_log.league_id and la.user_id = auth.uid()));
