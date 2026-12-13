-- Private leagues and seasons: a hard-to-guess board link anyone can open (recdraft.app/b/<token>).
-- Its own table (RLS on, no policies) so the token is never readable through the public API.
-- Made on first share; "Reset link" replaces it.
create table season_share_links (
  season_id uuid primary key references seasons on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);
alter table season_share_links enable row level security;
