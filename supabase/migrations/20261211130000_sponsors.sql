-- Sponsors: a logo (with a light or dark tile behind it so all-white or all-black
-- logos show in both themes), a name and an optional link. The league's list shows
-- on its home page and every draft board; a season can use its own list instead.
create table sponsors (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues on delete cascade,
  -- null = the league's list; otherwise that season's own list
  season_id uuid references seasons on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  link_url text,
  -- In the public photos bucket under <league id>/sponsor-*.png
  logo_path text not null,
  tile text not null default 'light' check (tile in ('light', 'dark')),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index on sponsors (league_id, season_id, sort_order);
alter table sponsors enable row level security;
-- Public, like the boards they're on; written with the server key after admin checks
create policy "public read" on sponsors for select using (season_id is null or season_visible(season_id));

alter table seasons add column own_sponsors boolean not null default false;
