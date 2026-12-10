-- Pairs an admin marked "Not the same person", so Merge & fix stops suggesting them.
create table player_merge_dismissals (
  league_id uuid not null references leagues on delete cascade,
  player_a uuid not null references players on delete cascade,
  player_b uuid not null references players on delete cascade,
  primary key (player_a, player_b),
  check (player_a < player_b)
);
alter table player_merge_dismissals enable row level security;
create policy "admins read" on player_merge_dismissals for select using (is_league_admin(league_id));
