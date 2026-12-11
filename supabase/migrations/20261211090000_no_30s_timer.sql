-- 30 seconds is no longer a pick timer choice
update seasons set pick_seconds = 60 where pick_seconds = 30;
alter table seasons drop constraint seasons_pick_seconds_check;
alter table seasons add constraint seasons_pick_seconds_check check (pick_seconds in (60, 90, 120, 180, 300));
