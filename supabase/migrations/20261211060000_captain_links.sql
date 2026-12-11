-- Permanent captain links (/c/<token>): one per team, tied to that team's captain.
-- Opening it logs the captain in and opens the season's board, until the season is
-- archived. Changing the team's captain makes the old link stop working.
create table captain_links (
  team_id uuid primary key references teams on delete cascade,
  captain_player_id uuid not null references players on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);
alter table captain_links enable row level security; -- server only
