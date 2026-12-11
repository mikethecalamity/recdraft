-- Site-wide text that site admins can edit (the About page, for now).
create table site_content (
  key text primary key,
  body text not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table site_content enable row level security;
create policy "public read" on site_content for select using (true);
-- Changes go through server actions that check for a site admin.
