-- A guest link to make a season's (league) mock draft: /m/<token>. Editable by
-- whoever has it until the draft starts; after that it just shows the mock.
create table mock_draft_links (
  season_id uuid primary key references seasons on delete cascade,
  token text not null unique,
  email text,
  name text,
  created_by text,
  created_at timestamptz not null default now()
);
alter table mock_draft_links enable row level security; -- server only
