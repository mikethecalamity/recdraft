-- What contact info players and captains need (League settings → Contact info).
-- Phone on by default (the rule so far); email off.
alter table leagues add column require_player_phone boolean not null default true;
alter table leagues add column require_player_email boolean not null default false;
alter table leagues add column require_captain_phone boolean not null default true;
alter table leagues add column require_captain_email boolean not null default false;
