-- Custom player fields can be offered as a sort on the board's Players tab (like a DUPR rating)
alter table custom_fields add column sortable boolean not null default false;
