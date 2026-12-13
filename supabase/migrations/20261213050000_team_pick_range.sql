-- Some captains must pick within a range of the draft order (e.g. picks 1-4).
-- Null ends mean no limit. Shuffles keep inside the range; a set order is checked.
alter table teams add column pick_min smallint check (pick_min is null or pick_min >= 1);
alter table teams add column pick_max smallint check (pick_max is null or pick_max >= 1);
alter table teams add constraint teams_pick_range check (pick_min is null or pick_max is null or pick_min <= pick_max);
