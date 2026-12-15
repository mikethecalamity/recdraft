-- An admin can pause picks with no pick timer (captains can't pick until it's resumed)
alter table seasons add column picks_paused boolean not null default false;
