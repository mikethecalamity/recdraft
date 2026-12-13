-- How a season's sponsors combine with the league's:
--   none   = no sponsors at all
--   league = show the league's sponsors
--   add    = the league's sponsors, then the season's own after them
--   own    = only the season's own sponsors
-- (own_sponsors is kept in step: true only for 'own')
alter table seasons add column sponsors_mode text not null default 'league'
  check (sponsors_mode in ('none', 'league', 'add', 'own'));
update seasons set sponsors_mode = 'own' where own_sponsors;
