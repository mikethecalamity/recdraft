-- Team names are optional: no name means "Team <captain's first name>", which
-- follows the captain when they change.
alter table teams alter column name drop not null;

-- Names that are just the old default become "no name" so they follow the captain
update teams t set name = null
from players p
where p.id = t.captain_player_id and t.name = 'Team ' || p.first_name;
