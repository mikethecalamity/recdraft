-- Optional links: a league's own homepage, and a page for each season
-- (schedule, standings, etc.). Shown on the dashboard and public board.
alter table leagues add column homepage_url text check (homepage_url ~* '^https?://');
alter table seasons add column link_url text check (link_url ~* '^https?://');
