-- 0 = the pick timer is off: no timer (or Start button) on the board
alter table seasons drop constraint seasons_pick_seconds_check;
alter table seasons add constraint seasons_pick_seconds_check check (pick_seconds in (0, 60, 90, 120, 180, 300));
