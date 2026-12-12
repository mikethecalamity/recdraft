-- League privacy: after a season is locked, captains see every player's contact
-- info on the draft board (true, as before) or only their own team's (false).
alter table leagues add column captains_see_all_contacts boolean not null default true;
