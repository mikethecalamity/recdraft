-- Off: people who aren't the league's admins or captains see "Bob R." on public pages
alter table leagues add column public_last_names boolean not null default true;
