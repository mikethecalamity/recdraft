-- Each season has its own logo (shown faintly behind its draft board). New and
-- imported seasons start with the league's logo; changing the league logo later
-- only affects seasons made after that. Existing seasons keep today's league logo.
alter table seasons add column logo_path text;
update seasons s set logo_path = l.logo_path from leagues l where l.id = s.league_id;
