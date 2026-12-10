-- Seasons get a start/end month (stored as the 1st of the month) used for sorting,
-- and can be archived: archived seasons are "Past Seasons", the rest "Active Seasons".

alter table seasons add column ends_on date;
alter table seasons add column archived_at timestamptz;

alter table seasons add constraint seasons_month_start check (starts_on is null or extract(day from starts_on) = 1);
alter table seasons add constraint seasons_month_end check (ends_on is null or extract(day from ends_on) = 1);
alter table seasons add constraint seasons_end_after_start check (ends_on is null or starts_on is null or ends_on >= starts_on);

create index on seasons (league_id, archived_at, starts_on);
