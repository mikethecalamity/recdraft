-- Pick timer. Not started: both clock columns null. Running: clock_deadline is
-- when the current pick's time runs out. Paused: clock_paused_ms is the time left.
alter table seasons
  add column pick_seconds int not null default 120 check (pick_seconds in (30, 60, 90, 120, 180, 300)),
  add column clock_deadline timestamptz,
  add column clock_paused_ms int check (clock_paused_ms >= 0);
