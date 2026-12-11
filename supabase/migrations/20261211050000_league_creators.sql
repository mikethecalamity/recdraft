-- Who may create leagues during the invite-only beta: people a site admin approved
-- from an access request. (Site admins and existing league owners may too; the app checks.)
create table league_creators (
  email text primary key,
  approved_at timestamptz not null default now(),
  approved_by text
);
alter table league_creators enable row level security; -- server only
