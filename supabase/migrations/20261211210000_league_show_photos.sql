-- League setting: show player photos on draft boards (public, captain and admin
-- views of a draft). Off hides them everywhere on the boards; photos stay on file
-- and in admin player pages. Groundwork for a youth/privacy mode.
alter table leagues add column show_photos boolean not null default true;
