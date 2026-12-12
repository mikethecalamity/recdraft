-- League setting: sort people by first name (default) or last name, everywhere lists
-- of players appear (boards, rosters, analytics ties, the roster image, admin pages).
alter table leagues add column name_sort text not null default 'first' check (name_sort in ('first', 'last'));
